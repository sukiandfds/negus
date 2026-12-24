import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createAppServerClient} from '../server/execution/app-server-client.mjs';
import {modelWorkflow} from './model-workflow.fixture.mjs';

for (const timeout of [false,true]) test(timeout?'【测试】同步无人回答后同轮收到空结果并继续输出':'【测试】原生同步提问经线程映射，网页和通用 MCP 并发回答仅写回一次',{timeout:40000},async t=>{
  const f=await modelWorkflow(t,undefined,undefined,{ordinaryTitle:'【测试】提问卡验证'});
  const base={project:'ordinary',thread:f.ordinaryId};
  const {turnId}=await f.call('message_submit',{...base,submissionId:'ask',text:'请问我先查看项目还是模型。'});
  const root=await mkdtemp(path.join(tmpdir(),'negus-input-'));
  const script=path.join(root,'fixture.js');
  const original=process.env.CODEX_APP_SERVER_BIN;
  t.after(async()=>{
    if(original)process.env.CODEX_APP_SERVER_BIN=original;else delete process.env.CODEX_APP_SERVER_BIN;
    await rm(root,{recursive:true,force:true});
  });
  await writeFile(script,`
    if(process.argv.includes('--version')){console.log('codex-cli 0.177.3');process.exit()}
    const send=value=>console.log(JSON.stringify(value)),received=[];
    require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
      const m=JSON.parse(line);
      if(m.method==='ask')send({method:'item/tool/requestUserInput',id:0,params:{threadId:'native',turnId:m.params.turnId,questions:[{id:'q',question:'先看什么？',isOther:true}]}});
      if(!m.method){
        received.push(m);
        if(!Object.keys(m.result.answers).length)send({method:'item/completed',params:{threadId:'native',turnId:'${turnId}',item:{id:'after',type:'agentMessage',phase:'commentary',text:'继续已授权的检查'}}});
      }
      else if(m.id!=null)send({id:m.id,result:m.method==='read'?received:{}});
    });`);
  process.env.CODEX_APP_SERVER_BIN=script;
  const client=createAppServerClient({workingDirectory:root,codexHome:root});
  t.after(()=>client.close());
  client.subscribe(message=>f.execution.handleProtocolMessage({...message,params:{...message.params,threadId:base.thread}}));
  await client.request('ask',{turnId});
  const {question}=await f.call('question_get',base);
  assert.equal(question.requestId,0);
  if(timeout){
    await new Promise(resolve=>client.subscribe(m=>{if(m.params?.item?.id==='after')resolve()}));
    assert.deepEqual(await client.request('read'),[{id:0,result:{answers:{}}}]);
    const current=await f.call('question_get',base);
    assert.equal(current.question,null);
    assert.equal(current.active,true);
    assert.equal(f.controls.starts.length,1);
    assert.equal(f.execution.getStatus(base.thread).turnId,turnId);
    return;
  }
  const edit=await f.call('question_editing',{...base,turn:turnId,question:0,requestId:randomUUID()});
  assert.ok(edit.expiresAt>=question.expiresAt,JSON.stringify(edit));
  const [api,mcp]=await Promise.all([
    f.api('/api/session/user-input',{threadId:base.thread,requestId:0,turnId,answers:{q:{answers:['项目']}}}),
    f.call('question_answer',{...base,question:0,choices:{q:'模型'},requestId:randomUUID()})
  ]);
  assert.equal(Number(api.status===200)+Number(!mcp.isError),1);
  assert.deepEqual(await client.request('read'),[{id:0,result:{answers:{q:{answers:[api.status===200?'项目':'模型']}}}}]);
  assert.equal((await f.call('question_get',base)).question,null);
  assert.equal(f.controls.starts.length,1);
});

test('【测试】原生异步运行中，网页与 MCP 竞答只追加一次，不另起轮次',async t=>{
  const f=await modelWorkflow(t,undefined,undefined,{ordinaryTitle:'【测试】提问卡验证'});
  const base={project:'ordinary',thread:f.ordinaryId};
  const {turnId}=await f.call('message_submit',{...base,submissionId:'ask',text:'请问我先查看项目还是模型。'});
  const item={id:'async_chat',type:'agentMessage',delivery:'async',phase:'commentary',text:'先看什么？',
    questions:[{title:'先看什么？',options:['项目','模型']}]};
  const event={method:'item/completed',params:{threadId:base.thread,turnId,item}};
  f.execution.handleProtocolMessage(event);
  const [api,mcp]=await Promise.all([
    f.api('/api/session/user-input',{threadId:base.thread,requestId:item.id,turnId,answers:{q1:{answers:['项目']}}}),
    f.call('question_answer',{...base,question:item.id,choices:{q1:'模型'},requestId:randomUUID()})
  ]);
  assert.equal(Number(api.status===200)+Number(!mcp.isError),1,JSON.stringify([api,mcp]));
  assert.equal(f.controls.steers.length,1);
  assert.equal(f.controls.steers[0].expectedTurnId,turnId);
  assert.equal(f.controls.steers[0].threadId,base.thread);
  assert.match(JSON.stringify(f.controls.steers[0].input),api.status===200?/项目/:/模型/);
  f.execution.handleProtocolMessage(event);
  assert.equal((await f.call('question_get',base)).question,null);
  assert.equal(f.controls.starts.length,1);
});
