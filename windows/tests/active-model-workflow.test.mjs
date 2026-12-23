import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { modelWorkflow } from './model-workflow.fixture.mjs';
import { createCcSwitchConfigService } from '../server/models/cc-switch-config-service.mjs';
import { createGroupRoomStore } from '../server/group-chat/group-room-store.mjs';
import { createGroupTaskService } from '../server/group-chat/group-task-service.mjs';
import { backgroundTaskRoute, routeForTask, selectTaskRoute } from '../server/tasks/model-policy.mjs';

test('active default edit across ordinary, direct employee and two group employees', async t => {
  let id, database;
  const A='fixture-a', B='fixture-b', C='fixture-c';
  const f=await modelWorkflow(t,undefined,async(opts,root)=>{
    database=path.join(root,'cc.db');
    opts.sharedConfig=createCcSwitchConfigService({database});
    const seed={name:'fixture',baseUrl:'https://fixture.invalid',apiKey:'fixture',model:A,reasoningEffort:'high'};
    ({id}=await opts.sharedConfig.save(seed));
    await opts.sharedConfig.save({...seed,name:'backup',baseUrl:'https://backup.invalid'});
    const db=new DatabaseSync(database);db.prepare('UPDATE providers SET is_current=1 WHERE id=?').run(id);db.close();
    await mkdir(opts.runtimeRoot,{recursive:true});
    await writeFile(path.join(opts.runtimeRoot,'model-catalog.json'),JSON.stringify({['ccswitch_'+id]:{
      baseUrl:seed.baseUrl,models:[A,B,C].map(model=>({model,id:model}))}}));
    const previous=process.env.NEGUS_INSTALL_ROOT;process.env.NEGUS_INSTALL_ROOT=root;
    t.after(()=>{if(previous===undefined)delete process.env.NEGUS_INSTALL_ROOT;else process.env.NEGUS_INSTALL_ROOT=previous;});
    await writeFile(path.join(root,'runtime/model-routing.json'),JSON.stringify({version:1,channels:[{name:'fixture'},{name:'backup'}]}));
  });
  const provider='ccswitch_'+id;
  const api=async(url,body,status=200)=>{const r=await f.api(url,body);assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};
  await api('/api/model-defaults',{archivedProviderIds:['hidden'],providerId:provider,model:provider+'::'+C,effort:'medium'});
  const global=await api('/api/model-defaults');
  const getEntry=async()=>(await api('/api/model-channels?refresh=1')).channels.find(e=>e.id===id);
  const opened=await getEntry();
  const submit=async(threadId,label,extra={})=>{
    const r=await api('/api/session/message',{threadId,text:label,submissionId:label,...extra},202);
    const start=f.controls.starts.at(-1);assert(start.input.some(i=>i.text?.includes(label)));
    return {r,start};
  };
  const ordinary=async(model='')=> (await api('/api/session',{modelProviderId:provider,model},201)).threadId;
  const old=await ordinary();
  const direct=f.workers[0], thread=f.ids[direct.id], identity=f.registry.require(direct.id).conversationId;
  assert.equal((await f.call('conversation_model_set',{project:direct.projectKey,thread,model:A,modelProviderId:provider})).state,'pending_application');
  const emp=await submit(thread,'员工保存前',{conversationId:identity});
  const held=await submit(old,'普通保存前');assert.equal(held.start.model,A);
  const room=await createGroupRoomStore({stateFile:path.join(f.root,'room.json'),roomId:'group',project:'夹具',
    agentDefinitions:[{id:'one',name:'甲'},{id:'two',name:'乙'}]});
  const group=await createGroupTaskService({stateRoot:path.join(f.root,'group'),projectRoot:f.root,room,modelProviders:f.providers,appServerClient:f.clients.get('current')});
  t.after(async()=>{await group.close();await room.close();});
  await group.updateAgentSettings('one',{model:A,modelProviderId:provider});
  await group.updateAgentSettings('two',{model:C,modelProviderId:provider});
  const until=async cb=>{for(let n=0;n<500;n++){if(cb())return;await delay(10);}assert.fail('group checkpoint timed out: '+JSON.stringify(group.tasks().map(({state,error})=>({state,error}))));};
  const say=async agent=>{
    await group.receive({requestId:agent,agentIds:[agent],message:{type:'human',authorId:'u',authorName:'用户',text:'请回复 '+agent,attachments:[]}});
    await until(()=>group.tasks().some(t=>t.agentId===agent && t.runtime.turnId));
    const task=group.tasks().find(t=>t.agentId===agent);
    const start=f.controls.created.find(s=>s.threadId===task.runtime.threadId);
    assert.equal(start.model,agent==='one'?A:C);return task;
  };
  const g1=await say('one');
  const body={action:'saveDefaultModel',id,model:B,expectedVersion:opened.version};
  for(const extra of [{name:'bad'},{keyMode:'clear'},{multiplier:'2'}])
    await api('/api/model-channels',{...body,...extra},400);
  await api('/api/model-channels',{...body,reasoningEffort:''},409);
  await api('/api/model-channels',body);
  assert.equal((await getEntry()).model,B);
  const refreshed=await api('/api/model-defaults');
  assert.deepEqual(refreshed,{...global,model:provider+'::'+B});
  const home=await api('/api/session',{modelProviderId:refreshed.providerId,model:refreshed.model},201);
  const first=await submit(home.threadId,'首页新建首发');
  assert.equal(first.start.model,B);
  await f.clients.get(provider).finish(first.start.threadId);
  const task=await routeForTask(f.providers,{id:'developer'}, {}, []);
  assert.equal(task.modelProviderId,provider);
  assert.equal(task.model,B);
  assert.equal(task.reasoningEffort,'medium');
  const client=f.clients.get(provider);
  assert.equal(f.controls.active.get(held.start.threadId),held.r.turnId);
  assert.equal(emp.start.model,A);
  assert.equal(f.controls.active.get(emp.start.threadId),emp.r.turnId);
  assert.equal(group.tasks().find(t=>t.id===g1.id).runtime.model,A);
  await client.finish(g1.runtime.threadId,null,'甲原轮回复');
  await until(()=>room.snapshot().messages.some(m=>m.authorId==='one'&&m.text==='甲原轮回复'));
  const g2=await say('two');await client.finish(g2.runtime.threadId,null,'乙独立回复');
  await until(()=>room.snapshot().messages.some(m=>m.authorId==='two'&&m.text==='乙独立回复'));
  await client.finish(held.start.threadId);await client.finish(emp.start.threadId);
  for(const [tid,label,model,extra] of [[old,'普通原会话',A,{}],[thread,'员工原会话',A,{conversationId:identity}],
    [await ordinary(),'新会话配置默认',B,{}],[await ordinary(C),'新会话显式',C,{}]]) {
    const {start}=await submit(tid,label,extra);assert.equal(start.model,model);await client.finish(start.threadId);
    const history=await api('/api/session?threadId='+tid+(extra.conversationId?'&conversationId='+identity:''));
    assert(history.messages.some(m=>m.text==='隔离夹具回复'));
  }
  assert.equal((await backgroundTaskRoute(f.providers)).model,B);
  const fallback=await selectTaskRoute(f.providers,{model:A,modelProviderId:provider},{tasks:[{
    model:A, modelProviderId:provider, state:'failed',error:'HTTP 503',updatedAt:new Date().toISOString()}]});
  assert.notEqual(fallback.modelProviderId,provider);assert.equal(fallback.model,A);
});

test('live client without a fetched catalog keeps its existing model when the channel default changes',async t=>{
  const f=await modelWorkflow(t);
  const provider='ccswitch_a', live=f.providers.providers().find(p=>p.id===provider);
  await f.providers.getClient({modelProviderId:provider});
  const records=await f.providers.sharedConfig.runtimeProviders();
  const row=records.find(r=>r.id===provider);
  row.defaultModel='new-default';row.models=[{model:row.defaultModel}];
  await f.providers.refreshShared({force:true});
  assert.equal(f.providers.resolveRoute({modelProviderId:provider}).model,'new-default');
  assert.equal(f.providers.resolveRoute({modelProviderId:provider,model:live.defaultModel}).model,live.defaultModel);
});

test('a channel default outside the last supplier catalog never silently starts the first listed model', async t=>{
  const f=await modelWorkflow(t,undefined,async(opts)=>{
    await mkdir(opts.runtimeRoot,{recursive:true});
    await writeFile(path.join(opts.runtimeRoot,'model-catalog.json'),JSON.stringify({ccswitch_a:{
      baseUrl:'https://a.invalid/v1',models:[{id:'catalog-only',model:'catalog-only'}]}}));
  });
  const r=await f.api('/api/session',{modelProviderId:'ccswitch_a'});
  assert.equal(r.status,400);assert.match(r.body.error,/fixture-a/);assert.equal(f.controls.created.length,0);
});
