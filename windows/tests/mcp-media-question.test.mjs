import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import {modelWorkflow} from './model-workflow.fixture.mjs';
import {createChatPluginAttachments} from '../server/chat-plugin-attachments.mjs';
import {createMediaService} from '../server/media/media-service.mjs';
import {externalRoutes} from '../server/external-assistant/routes.mjs';
import {listenRuntimeMcp} from '../server/external-assistant/runtime-mcp.mjs';
import {messageFromThreadItem} from '../server/conversations/content-blocks.mjs';
import {approvalInbox} from '../server/external-assistant/approvals.mjs';
import {projectEvents} from '../server/external-assistant/project-events.mjs';

test('异步提问在轮次结束后仍能从网页和 MCP 读取，回答只提交一次',async t=>{
  const f=await modelWorkflow(t,undefined,undefined,{ordinaryTitle:'【测试】提问卡验证'});
  const base={project:'ordinary',thread:f.ordinaryId};
  const submitted=await f.call('message_submit',{...base,submissionId:'ask',text:'请用提问卡问我先检查项目还是模型'});
  const run=f.controls.starts.at(-1);
  const item={type:'agentMessage',id:'call_ask',delivery:'async',phase:'final_answer',text:'先检查项目还是模型\n- 项目\n- 模型',
    questions:[{title:'先检查项目还是模型',options:['项目','模型']}]};
  f.execution.handleProtocolMessage({method:'item/completed',params:{threadId:base.thread,turnId:submitted.turnId,item}});
  await f.clients.get(run.provider).finish(run.threadId);
  const {question}=await f.call('question_get',base);
  assert.equal(question?.requestId,item.id);
  const web=await f.api('/api/session/user-input?threadId='+base.thread);
  assert.deepEqual(web.body.request,question);
  const args={...base,question:item.id,choices:{q1:'项目'},requestId:randomUUID()};
  const answer=await f.call('question_answer',args);
  assert.ok(!answer.isError,JSON.stringify(answer));
  assert.equal((await f.call('question_get',base)).question,null);
  assert.ok((await f.call('question_answer',{...args,requestId:randomUUID()})).isError);
  assert.equal(f.controls.starts.length,2);
  assert.match(JSON.stringify(f.controls.starts.at(-1)),/项目/);
  const second=f.controls.starts.at(-1);
  f.execution.handleProtocolMessage({method:'item/completed',params:{threadId:base.thread,turnId:answer.turnId,item:{...item,id:'second'}}});
  await f.clients.get(second.provider).finish(second.threadId);
  const webAnswer=await f.api('/api/session/user-input',{threadId:base.thread,requestId:'second',answers:{q1:{answers:['模型']}}});
  assert.equal(webAnswer.status,200,JSON.stringify(webAnswer.body));
  assert.equal((await f.call('question_get',base)).question,null);
  assert.match(JSON.stringify(f.controls.starts.at(-1)),/模型/);
});

test('原审批等待决定、超时保留原单，晚到的决定覆盖旧回执',async t=>{
  const projectRoot=await mkdtemp(path.join(os.tmpdir(),'negus-wait-'));
  t.after(()=>rm(projectRoot,{recursive:true,force:true}));
  const events=projectEvents(projectRoot);
  const inbox=approvalInbox(events,{projectRoot,approvalWaitMs:40});
  const p={projectId:'local'};
  const ctx={actor:'研发',credentialId:'unit',callId:randomUUID(),requestId:'once'};
  const item=await inbox.request(p,ctx,{operation:'image_generate',target:'image',revision:'1',summary:'测试'});
  assert.equal((await inbox.wait('local',item,undefined,false)).waitState,'submitted');
  assert.equal((await events.history('local')).some(r=>r.tool==='approval_wait'),false);
  const timeout=await inbox.wait('local',item);
  assert.equal(timeout.waitState,'timeout');
  assert.equal(timeout.state,'pending');
  const waiting=inbox.wait('local',item);
  await inbox.decide('local',item.id,item.fingerprint,'reject');
  assert.equal((await waiting).state,'rejected');
  assert.equal((await inbox.wait('local',item)).state,'rejected');
  assert.equal((await inbox.wait('local',item,undefined,false)).state,'rejected');
  assert.equal((await inbox.list('local')).length,1);
  assert.equal((await events.history('local')).find(r=>r.tool==='approval_wait').callId,ctx.callId);
});

test('后台对话出图经白边、读取、登记、重新打开，原编号按来源隔离',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'negus-media-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const media=createMediaService({uploadRoot:path.join(root,'uploads')});
  const chatPluginAttachments=createChatPluginAttachments(media);
  t.after(()=>chatPluginAttachments.close());
  const png=await sharp({create:{width:24,height:36,channels:3,background:'#0088ee'}}).png().toBuffer();
  const image=path.join(root,'input.png');await writeFile(image,png);
  const project={projectId:'p',conversations:[],agentIds:[]};
  const task={id:'task',workProjectId:'p',source:{},runtime:{}};
  const versions=[],uploads=new Map();
  const events=projectEvents(root);
  const ext=externalRoutes({projectRoot:root,media,chatPluginAttachments,events,approvalWaitMs:25,conversations:{},
    conversationImageClient:{generate:async()=>({outputs:[{path:image,url:'https://example.invalid/image',mimeType:'image/png'}]})},
    directory:{list:async()=>({projects:[project]})},tasks:{taskById:()=>task,tasks:()=>[task]},
    museMessages:{saveUpload:(_,file,sha256,size)=>uploads.set(file,{sha256,size}),submittedFile:(_,file)=>uploads.get(file)},
    artifacts:{list:()=>versions.length?[{id:'a',workProjectId:'p',taskId:'task',currentVersion:1,versions}]:[],
      publish:async ({mediaId,createdByName})=>{assert.equal(createdByName,'研发');const row={id:'a',version:1,sourceMediaId:mediaId,...uploads.get(mediaId)};versions.push(row);return row;}}});
  const runtime=await listenRuntimeMcp(ext.runtimeServer);t.after(()=>runtime.close());
  async function call(name,args,identity='one') {
    const config=runtime.config(identity,()=>({actor:'研发',nativeTools:true,taskId:'task',threadIds:[identity]}))['mcp_servers.negus'];
    const response=await fetch(config.url,{method:'POST',headers:{...config.http_headers,accept:'application/json, text/event-stream','content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
    const {result,error}=await response.json();assert.ok(result,JSON.stringify(error));
    if (identity==='other') return result.isError;
    assert.ok(!result.isError,result.content[0].text);
    return result.structuredContent||JSON.parse(result.content[0].text);
  }
  const attachment={name:'memo.txt',mimeType:'text/plain',text:'蓝伞🌂'};
  const memo=await call('media_file',{action:'file_upload',project:'p',attachment,requestId:'memo'});
  const args={action:'file_read',file:memo.file,project:'p'};
  const first=await call('media_file',{...args,encoding:'utf8',size:7});
  assert.equal(first.content,'蓝伞');
  assert.equal(first.next,6);
  const last=await call('media_file',{...args,encoding:'utf8',offset:first.next});
  assert.equal(last.content,'🌂');
  assert.equal(last.next,null);
  assert.equal((await call('media_file',args)).content,Buffer.from(attachment.text).toString('base64'));
  const result=await call('chat_image',{action:'generate_image',prompt:'蓝色'});
  const file=result.outputs[0].file;
  assert.ok(file && result.callId);
  assert.equal(messageFromThreadItem({type:'mcpToolCall',server:'negus',tool:'chat_image',status:'completed',result:{structuredContent:result}},media.register).blocks[0].file.id,file);
  assert.equal(await call('image_border',{file},'other'),true);
  const border=await call('image_border',{file});
  assert.deepEqual([border.width,border.height],[1040,1581]);
  const read=(file,project)=>call('media_file',{action:'file_read',file,project,size:3});
  assert.equal((await read(border.file)).content,'/9j/');
  const saved=await call('media_artifact',{action:'artifact_record',file:border.file,project:'p',task:'task',requestId:'save'});
  const opened=await call('media_artifact',{action:'artifact_open',project:'p',artifact:saved.artifact});
  assert.equal((await read(opened.resource.file,'p')).content,'/9j/');
  assert.equal(versions.length,1);
  const pending = await call('approval',{action:'owner_action_request',project:'p',ownerAction:'review',target:'本次测试图片',requestId:'only-once'},'approval');
  assert.equal(pending.state,'pending',JSON.stringify(pending));
  assert.equal(pending.waitState,'timeout');
  const proposal={action:'maintenance_request',project:'p',target:'服务',revision:'1',reason:'演练',requestId:'submit'};
  const submitted=await call('approval_config',{...proposal,waitForDecision:false},'approval');
  assert.equal(submitted.waitState,'submitted');
  assert.equal(submitted.state,'pending');
  const replay=await call('approval_config',proposal,'approval');
  assert.equal(replay.id,submitted.id);
  assert.equal(replay.waitState,'timeout');
  const {items}=await call('approval',{action:'approval_list',project:'p',id:pending.id},'approval');
  assert.equal(items[0].state,'pending');
});

test('同步和异步入口先截取三题与二十个选项，过滤异常数据并统一字段上限', async()=>{
  const {publicUserInputRequest:parse}=await import('../server/execution/protocol.mjs');
  const options=Array.from({length:21},()=>({label:'字'.repeat(260),description:'a'.repeat(1100)}));
  const questions=Array.from({length:4},(_,i)=>({id:'q'+(i+1),isOther:true,header:'题'.repeat(121),question:'问'.repeat(4001),options}));
  const sync=parse({id:'card',method:'item/tool/requestUserInput',params:{questions,threadId:'t',turnId:'r',itemId:'card',isBlocking:false}});
  const asyncCard=questions=>parse({method:'item/completed',params:{threadId:'t',turnId:'r',item:{type:'agentMessage',delivery:'async',id:'card',questions}}});
  const rows=questions.map(q=>({...q,title:q.question}));
  Object.defineProperty(rows,3,{get(){throw Error('读取了第四题')}});
  Object.defineProperty(options,20,{get(){throw Error('读取了第21个选项')}});
  const card=asyncCard(rows);
  assert.deepEqual(card,sync);
  const [q]=card.questions;
  assert.deepEqual([card.questions.length,q.header.length,q.question.length,q.options.length,q.options[0].label.length,q.options[0].description.length],[3,120,4000,20,240,1000]);
  assert.equal(asyncCard([null,{},undefined]),null);
  assert.deepEqual(asyncCard([{title:'选择',options:[null,'项目']}]).questions[0].options,[{label:'项目',description:''}]);
});
