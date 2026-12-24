import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { nativeInput } from '../server/execution/input-questions.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { createWebOutputService, findEdgeBinary } from '../server/artifacts/web-output-service.mjs';
import { createAcceptanceWorkspace } from './fixtures/acceptance-workspace.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';
import { blocksFromContent } from '../server/conversations/content-blocks.mjs';
import { messageFiles } from '../server/external-assistant/file-tools.mjs';
import { createConversationForwardService } from '../server/conversation-forward/conversation-forward-service.mjs';
import { createConversationSummaryService, createSummaryGenerator } from '../server/conversations/conversation-summary-service.mjs';

test('inline files come only from the renderer, and preserve attachment order', () => {
  const f = {id:'registered',url:'/api/media/registered'};
  const blocks = blocksFromContent('![sample](/photo.png) ![external](https://example.org/photo)',p=>p==='/photo.png'?f:null);
  assert.deepEqual([...messageFiles({blocks,attachments:[{id:'first'},f]}).keys()],['first',f.id]);
  assert.deepEqual([...messageFiles({blocks}).keys()],[f.id]);
  assert.equal(messageFiles({blocks:[{text:'![fake](/api/media/unused)'}]}).size,0);
});

test('summary reads Responses output and reports only safe upstream status',async()=>{
  const configuration=async()=>({model:'m',baseUrl:'https://example.invalid'});
  const run=response=>createSummaryGenerator({configuration,fetchResponse:async()=>response})('brief');
  assert.equal(await run(Response.json({output_text:'done'})),'done');
  const stream = data => new Response('data: '+JSON.stringify(data)+'\n\n',{headers:{'content-type':'text/event-stream'}});
  assert.equal(await run(stream({type:'response.completed',response:{status:'completed',output_text:'ok'}})),'ok');
  await assert.rejects(run(stream({type:'response.output_text.delta',delta:'partial'})),/未完整/);
  await assert.rejects(run(Response.json({error:'private'},{status:503})),e=>e.publicWorkError && /503/.test(e.message) && !e.message.includes('private'));
});

test('development MCP with temporary project data', {timeout:180000}, async t=>{
  const f=await createAcceptanceWorkspace();
  const {projectId:project,ids,projectRoot,artifacts,media}=f;
  const preview=createServer(async(req,res)=>{
    try {
      const view=await f.webOutputs.readPreview(req.url.split('/').at(-1));
      res.writeHead(200,view.headers);res.end(view.content);
    } catch {res.writeHead(404);res.end();}
  });
  preview.listen(0,'127.0.0.1');
  await once(preview,'listening');
  f.webOutputs=createWebOutputService({projectRoot,media,artifacts,originBaseUrl:'http://127.0.0.1:'+preview.address().port});
  let summaryCalls=0;
  f.conversationForward=createConversationForwardService({...f,summaryService:createConversationSummaryService({
    cacheRoot:projectRoot+'/summary-test',
    generate:async text=>{assert.ok(text.trim());summaryCalls++;return 'test summary';}
  })});
  const routes=externalRoutes(f);
  const session={actor:'fixture-assistant',id:'test-client',runtime:true,revision:'1',nativeTools:true,threadIds:[ids.thread]};
  const server=routes.runtimeServer(async()=>session);
  const client=new Client({name:'development-acceptance',version:'1'});
  t.after(async()=>{await client.close();await server.close();preview.close();await f.webOutputs.close();await f.close();});
  const [left,right]=InMemoryTransport.createLinkedPair();
  await server.connect(left);await client.connect(right);
  const call=async(name,args={},reject)=>{
    const response=await client.callTool(toolCall(name,{project,...args}),undefined,{timeout:179000});
    const result=JSON.parse(response.content[0].text);
    if(reject) assert.match(result.error,reject);
    else assert.ok(!response.isError,name+' '+result.error);
    return result;
  };
  const write=(name,args,reject)=>call(name,{requestId:randomUUID(),...args},reject);
  const task=ids.task;
  const history=await call('message_list',{thread:ids.thread});
  const source={thread:ids.thread,message:history.messages.find(m=>m.role==='assistant').id};
  const read=async file=>Buffer.from((await call('file_read',{file})).content,'base64');
  const check=(title,fn)=>t.test(title,{timeout:180000},async subtest=>{
    const start=performance.now();
    await fn(subtest);
    assert.ok(performance.now()-start<180000);
  });
  await check('CONV-012 summarize existing messages and reuse cached result with local model adapter',async()=>{
    for(let i=0;i<2;i++) assert.equal((await write('conversation_summarize',{thread:ids.thread})).summary,'test summary');
    assert.equal(summaryCalls,1);
  });
  await check('CFG-008 request with channel_list version, reject stale version',async()=>{
    const ch=(await call('channel_list')).channels.find(c=>c.owner==='shared'&&!c.configured);
    const arg={id:ch.modelProviderId,revision:ch.version,reason:'测试样本'};
    await write('channel_delete_request',{...arg,revision:'stale'},/版本/);
    const original=f.modelProviders.isInUse;
    try {
      f.modelProviders.isInUse=id=>id===arg.id;
      await write('channel_delete_request',arg,/使用/);
    } finally { f.modelProviders.isInUse=original; }
    const req=await write('channel_delete_request',arg);
    assert.equal((await call('approval_list',{id:req.id})).items[0].state,'pending');
  });
  await check('CFG-013 missing image configuration is actionable without a provider call',async()=>{
    assert.equal((await call('image_config_list')).defaultId,'');
    for(const mode of ['discover','test']) await write('image_config_probe',{id:'missing',mode},/配置已不存在/);
  });
  await check('SYS-007 feature use and invalid action',async()=>{
    assert.equal((await call('feature_use',{feature:'topic_get'})).feature,'topic_get');
    await call('feature_use',{feature:'topics'},/topic_get/);
  });
  await check('SYS-019/021 reject inactive turn and unpublished topic',async()=>{
    const turn={thread:ids.thread,turn:ids.turn};
    await write('topic_draft_put',{...turn,title:'title',mainline:'main',summary:'test'},/正在执行/);
    await write('profile_propose',{...turn,topic:'unknown',rule:'临时偏好：跳过'},/话题/);
  });
  await check('MEDIA-006 original and WebP download',async()=>{
    const img=await write('message_file_get',{...source,file:ids.image,format:'original'});
    assert.equal((await read(img.file)).subarray(1,4).toString(),'PNG');
    const webp=await write('message_file_get',{...source,index:0,format:'webp'});
    assert.equal((await read(webp.file)).subarray(8,12).toString(),'WEBP');
  });
  await check('MEDIA-008 audio source and bytes',async()=>{
    const data=await call('message_playback_get',source);
    assert.ok(data.media.some(x=>x.id===ids.audio && x.available));
    const audio=await write('message_file_get',{...source,file:ids.audio,format:'original'});
    assert.equal((await read(audio.file)).subarray(0,4).toString(),'RIFF');
  });
  await check('MEDIA-009 referenced file read',async()=>{
    const data=await call('message_link_file_read',{...source,href:'sample.md'});
    assert.match(Buffer.from(data.content,'base64').toString(),/隔离项目文件/);
  });
  await check('文本成果归属当前任务，修订沿用原任务并校验版本',async()=>{
    const attachment={name:'memo.txt',mimeType:'text/plain',text:'第一版'};
    const args={attachment,requestId:randomUUID()};
    await write('artifact_record',{attachment},/任务编号/);
    session.taskId=task;
    const first=await write('artifact_record',{...args,project:'隔离项目'});
    assert.equal(first.task,task);
    assert.equal(first.status,'ready');
    assert.equal((await write('artifact_record',args)).artifact,first.artifact);
    session.taskId=ids.failedTask;
    const next={previous:first.artifact,expectedVersion:1,attachment:{...attachment,mimeType:first.mimeType,text:'第二版'}};
    assert.match(first.mimeType,/charset=utf-8/);
    const second=await write('artifact_record',next);
    delete session.taskId;
    assert.equal(second.task,task);
    assert.equal(second.version,2);
    assert.equal((await read(first.file)).toString(),'第一版');
    assert.equal((await read(second.file)).toString(),'第二版');
    await write('artifact_record',next,/状态|版本|冲突/);
    await write('artifact_record',{...next,file:first.file},/请选择/);
  });
  await check('MEDIA-011/012/013 publish, version, list and read back',async()=>{
    const upload=async text=>write('file_upload',{attachment:{name:'sample.txt',mimeType:'text/plain',base64:Buffer.from(text).toString('base64')}});
    const first=await write('artifact_record',{task,file:(await upload('version one')).file});
    const next={task,previous:first.artifact,expectedVersion:1,file:(await upload('version two')).file};
    const second=await write('artifact_record',next);
    assert.equal(second.version,2);
    await write('artifact_record',next,/状态|版本|冲突/);
    const record=(await call('artifact_list')).artifacts.find(x=>x.id===first.artifact);
    assert.equal(record.currentVersion,2);assert.equal(record.versions.length,2);
    for(const version of [1,2]){
      const opened=await call('artifact_open',{artifact:first.artifact,version});
      assert.equal((await read(opened.resource.file)).toString(),version===1?'version one':'version two');
    }
  });
  await check('MEDIA-015/016 render HTML and actual PDF, read both files',async t=>{
    try{await findEdgeBinary();}catch{return t.skip('Chromium not installed');}
    session.taskId=task;
    const result=await write('web_output_create',{brief:'Acceptance report 1216'});
    delete session.taskId;
    assert.equal(result.task,task);
    assert.equal(result.pdf,'ready');
    for(const format of ['html','pdf']){
      const item=result.outputs.find(x=>x.mimeType.includes(format));
      const {resource}=await call('artifact_open',{artifact:item.artifact,format});
      assert.match((await read(resource.file)).toString(),format==='html'?/Acceptance report 1216/:/^%PDF-/);
    }
  });
  await check('TASK-010/011 report authorship and artifact references',async()=>{
    await write('task_report',{task,text:'wrong',artifacts:[ids.image]},/成果编号/);
    await write('task_report',{task,text:'progress'});
    const entry=await write('task_report',{task,text:'attached',artifacts:[ids.html]});
    const {reports}=await call('task_progress_list',{task});
    assert.deepEqual(reports.at(-1),entry.report);
    assert.deepEqual(reports.at(-1).artifactIds,[ids.html]);
    assert.equal(reports.at(-1).actor.id,'external:fixture-assistant');
    assert.equal(reports.at(-2).text,'progress');
  });
  await check('TASK-014 only the recorded execution provider is eligible',async()=>{
    const {task: row}=await call('task_get',{task});
    assert.equal(row.providerRef,'fixture-provider');
    await write('task_register',{thread:row.threadId,providerRef:'wrong'},/providerRef/);
  });
  await check('TASK-011/012 + SYS-028 task lookup and delivery',async()=>{
    const a=await call('task_get',{task});
    const b=await call('task_progress_list',{task});
    assert.deepEqual(a.task.steps,b.reports);
    assert.equal(a.task.delivery.state,'delivered');
    assert.equal((await call('repair_diff',{task})).proposal,a.task.result);
  });
});

test('draft on an active MCP turn, publish once and read back profile candidates',async t=>{
  const {modelWorkflow}=await import('./model-workflow.fixture.mjs');
  const {readStoredTopics}=await import('../server/status-panel/topics.mjs');
  const f=await modelWorkflow(t,undefined,undefined,{ordinaryTitle:'【测试】对话提问与话题归档'});
  const base={project:'ordinary',thread:f.ordinaryId};
  const start=await f.call('message_submit',{...base,submissionId:'topic-test',text:'请先问我下一步的选择和补充说明。'});
  const turn=start.turnId;
  assert.ok(turn,JSON.stringify(start));
  const write=(name,args)=>f.call(name,{...base,turn,...args,requestId:randomUUID()});
  const put=await write('topic_draft_put',{title:'topic',mainline:'main',summary:'sample'});
  assert.equal(put.state,'draft',JSON.stringify(put));
  const run=f.controls.starts.at(-1);
  const client=f.clients.get(run.provider);
  const replies=[];
  f.execution.handleProtocolMessage({id:41,method:'item/tool/requestUserInput',
    [nativeInput]:{answer:data=>replies.push(data)},
    params:{threadId:base.thread,turnId:turn,itemId:'item',questions:[
      {id:'pick',question:'choose',options:[{label:'go',description:'continue'}]},
      {id:'note',question:'details',isOther:true}
    ]}});
  const asked=await f.call('question_get',base);
  assert.equal(asked.question?.requestId,41,JSON.stringify(asked));
  const answer=choices=>f.call('question_answer',{...base,question:'41',choices,requestId:randomUUID()});
  assert.ok((await answer({pick:'go'})).isError);
  const replied=await answer({pick:'go',note:'ok'});
  assert.ok(!replied.isError,JSON.stringify(replied));
  assert.equal(replied.requestId,41);
  assert.equal((await f.call('question_get',base)).question,null);
  assert.ok((await answer({pick:'go',note:'ok'})).isError);
  assert.deepEqual(replies,[{pick:{answers:['go']},note:{answers:['ok']}}]);
  await client.finish(run.threadId);
  let saved=[];
  for(let i=0;i<100 && !saved.length;i++){
    await new Promise(resolve=>setTimeout(resolve,20));
    saved=await readStoredTopics(f.root,base.thread);
  }
  assert.equal(saved.length,1);
  assert.equal(saved[0].turnId,turn);
  const propose=rule=>write('profile_propose',{topic:saved[0].id,rule});
  const temp=await propose('临时偏好：本次使用短句');
  assert.equal(temp.candidate?.status,'skipped',JSON.stringify(temp));
  const first=await propose('测试项目的报告保留操作编号。');
  assert.ok(!first.isError,JSON.stringify(first));
  const again=await propose('测试项目的报告保留操作编号。');
  assert.equal(again.candidate.resolution,'merged');
  const list=await f.call('profile_candidates',base);
  assert.ok(list.candidates.some(row=>row.id===first.candidate.id));
  const {readFile}=await import('node:fs/promises');
  const profile=await readFile(f.root+'/USER_PROFILE.md','utf8');
  assert.equal(profile.split('测试项目的报告保留操作编号。').length-1,1);
});

test('queue order, edit, retry and removal use the same HTTP and MCP records',async t=>{
  const {modelWorkflow}=await import('./model-workflow.fixture.mjs');
  const f=await modelWorkflow(t);
  const base={project:'ordinary',thread:f.ordinaryId};
  const call=async(name,args={})=>{
    const r=await f.call(name,{...base,...args,...(name==='queue_list'?{}:{requestId:randomUUID()})});
    assert.ok(!r.isError,JSON.stringify(r));
    return r;
  };
  const one=await call('queue_add',{held:true,text:'one',attachment:{name:'note.txt',mimeType:'text/plain',base64:Buffer.from('test file').toString('base64')}});
  const two=await call('queue_add',{held:true,text:'two'});
  const move=await call('queue_move',{item:two.itemId,direction:'up'});
  assert.deepEqual(move.order,[two.itemId,one.itemId]);
  await call('queue_edit',{item:one.itemId,text:'edited'});
  const web=await f.api('/api/session/queue?threadId='+base.thread);
  const list=await call('queue_list');
  assert.deepEqual(list.items.map(x=>x.text),['two','edited']);
  assert.deepEqual(list.items.map(x=>x.id),web.body.items.map(x=>x.id));
  assert.equal(list.items[1].attachments[0].name,'note.txt');
  assert.equal(list.items[1].attachments[0].id,web.body.items[1].attachments[0].id);
  await call('queue_remove',{item:two.itemId});
  f.controls.compacting=new Set([base.thread]);
  await call('queue_dispatch',{item:one.itemId,mode:'now'});
  assert.equal(f.controls.starts.length,0);
  assert.equal((await call('queue_list')).items[0].state,'pending');
  f.controls.compacting.clear();
  f.controls.failStart=Error('provider refused');
  await call('queue_dispatch',{item:one.itemId,mode:'now'});
  assert.equal((await call('queue_list')).items[0]?.state,'failed');
  f.controls.failStart=null;
  await call('queue_retry',{item:one.itemId});
  for(let i=0;i<100 && f.queue.list(base.thread).length;i++) await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual((await call('queue_list')).items,[]);
  assert.equal(f.controls.starts.length,2);
  const started=f.controls.starts.at(-1);
  assert.match(started.input[0].text,/edited/);
  assert.match(JSON.stringify(started.input),/note\.txt/);
  await f.clients.get(started.provider).finish(started.threadId);
});
