import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createModelExecutionRecords} from '../server/models/model-execution-records.mjs';
import {createProviderMessaging} from '../server/conversations/provider-messaging.mjs';
import {createExecutionTracker} from '../server/execution/execution-tracker.mjs';
import {createFollowUpQueueService} from '../server/follow-up-queue/follow-up-queue-service.mjs';
import {createConversationRoutes} from '../server/conversations/routes/conversation-routes.mjs';
import {invoke} from '../server/external-assistant/invoke.mjs';
import {employeeEvents} from '../server/employees/events.mjs';

function ledger(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'goal-model-'));
  const records = createModelExecutionRecords(path.join(root,'records.sqlite'));
  t.after(()=>{records.close(); fs.rmSync(root,{recursive:true});});
  return records;
}

test('【测试】goal first output, automatic continuation and failure without ordinary send', async t=>{
  const records = ledger(t);
  const execution=createExecutionTracker({broadcast:()=>{}});
  t.after(()=>execution.close());
  const route = {model:'astra',reasoningEffort:'medium',lastSuccessfulSettings:null};
  const service = createProviderMessaging({index:{routes:{chat:route},owner:()=> 'astr'},
    ready:async()=>{},save:async()=>{},providers:{executionRecords:records}});
  const emit=async(method,params)=>{
    const event={method,params:{threadId:'chat',...params}};
    await service.handleProtocolMessage(event,execution);
    execution.handleProtocolMessage(event);
  };
  await emit('thread/goal/updated',{goal:{status:'active'}});
  for (const id of ['first','next','failed']) {
    route.reasoningEffort=id==='first'?'medium':id==='next'?'high':'low';
    await emit('turn/started',{turn:{id}});
    if(id==='first') assert.equal(records.lastSuccess('chat'),null);
    if(id!=='failed') await emit('item/agentMessage/delta',{turnId:id,delta:'ok'});
    await emit('turn/completed',{turn:{id,status:id==='failed'?'failed':'completed'}});
    const saved=records.lastSuccess('chat');
    assert.equal(saved?.model,'astra');
    assert.equal(saved.modelProviderId,'astr');
    assert.equal(route.lastSuccessfulSettings.reasoningEffort,saved.reasoningEffort);
    assert.equal(saved.reasoningEffort,id==='first'?'medium':'high');
  }
  assert.deepEqual(records.list('chat'),[]);
});

function queueFixture(t, initial) {
  let compacting = true;
  let status = {phase:'idle',active:false};
  let goal = initial;
  const calls = [];
  const execution = {getStatus:()=>status, hasActiveGoal:()=>goal?.status==='active'};
  const media = {resolveMany:()=>[]};
  const conversations = {
    goalTarget:()=>({source:conversations}),
    getGoal:async()=>({goal}),
    setGoal:async(_,patch)=>{
      calls.push(patch.objective || patch.status);
      goal={...goal,...patch};
      return {goal};
    },
    updateModel:async(_, model, options)=>{
      calls.push([model,options.continueSubmission]);
      return {reasoningEffort:options.reasoningEffort};
    },
    sendMessage:async(_,text)=>{
      calls.push(text);
      status={phase:'working',active:true,turnId:'user'};
      return {turn:{id:'user'}};
    },
  };
  const queue=createFollowUpQueueService({execution,media,conversations,
    publishThreadEvent:()=>{},isCompacting:()=>compacting});
  t.after(()=>queue.close());
  const route=createConversationRoutes({projectRoot:process.cwd(),execution,media,conversations,followUpQueue:queue});
  const submit=patch=>invoke(route,'/api/session/goal',{body:{threadId:'test',...patch}});
  const end=async()=>{
    const compacted=compacting;
    compacting=false;
    status={phase:'completed',active:false};
    queue.handleTurnTerminal({threadId:'test',status:'completed',compacted});
    await queue.withThreadLock('test',()=>{});
  };
  const send=()=>queue.enqueue({threadId:'test',text:'用户消息',submissionId:'msg-test',explicit:true});
  return {queue,calls,submit,end,send,route};
}

test('【测试】compacting: user message before queued goal, confirmed model only at dispatch',async t=>{
  const {queue,calls,submit,end,send}=queueFixture(t,null);
  const {queued}=await submit({objective:'原目标',status:'active',submissionId:'goal-test',
    modelSettings:{model:'astr::astra',reasoningEffort:'medium',continueCurrent:true}});
  await send();
  await queue.sendNow('test',queued.id);
  assert.deepEqual(calls,[]);
  await end();
  assert.deepEqual(calls,['用户消息']);
  assert.equal(queue.list('test')[0].id,queued.id);
  await end();
  assert.deepEqual(calls,['用户消息',['astr::astra','goal-test'],'原目标']);
  assert.deepEqual(queue.list('test'),[]);
});

for(const action of ['resume','pause','stop','already paused']){
  test('【测试】after compaction '+action,async t=>{
    const {queue,calls,submit,end,send,route}=queueFixture(t,{status:action==='already paused'?'paused':'active',createdAt:12,updatedAt:13});
    const original=await send();
    assert.equal(queue.list('test')[0].id,original.id);
    if(action==='pause')await submit({status:'paused'});
    if(action==='stop')assert.equal((await invoke(route,'/api/session/interrupt',{body:{threadId:'test'}})).status,'paused');
    await end();
    assert.deepEqual(queue.list('test'),[]);
    assert.equal(calls.at(-1),'用户消息');
    await end();
    assert.equal(calls.filter(c=>c==='active').length,action==='resume'?1:0);
  });
}

test('【测试】active goal insertion ignores selected provider and stays on the original turn',async()=>{
  const calls=[];
  const route=createConversationRoutes({projectRoot:process.cwd(),media:{resolveMany:()=>[]},
    execution:{getStatus:()=>({active:true,phase:'working',turnId:'original'}),hasActiveGoal:()=>true},
    followUpQueue:{withThreadLock:(_,fn)=>fn()},
    conversations:{steerMessage:async(...args)=>{calls.push(args);return {turnId:'original'};}}});
  const result=await invoke(route,'/api/session/message',{externalActor:false,body:{threadId:'thread',text:'插入',submissionId:'insertion',
    modelSettings:{model:'other::different',reasoningEffort:'high',continueCurrent:true}}});
  assert.equal(result.turnId,'original');
  assert.deepEqual(calls,[['thread','original','插入',[],'insertion']]);
});

test('【测试】paused goal manually resumed on a different provider keeps its objective',async()=>{
  const calls=[];
  const route=createConversationRoutes({projectRoot:process.cwd(),media:{resolveMany:()=>[]},
    execution:{getStatus:()=>({active:false})},followUpQueue:{withThreadLock:(_,fn)=>fn()},
    conversations:{
      getGoal:async()=>({goal:{objective:'原目标',status:'paused',tokenBudget:9000}}),
      getModelSelection:async()=>({current:{modelProviderId:'original'}}),
      updateModel:async(_,model,options)=>{calls.push(options.continueSubmission);return {modelProvider:'other',reasoningEffort:'high'};},
      setGoal:async(_,patch)=>{calls.push(patch);return {goal:patch};},
    }});
  await invoke(route,'/api/session/goal',{body:{threadId:'thread',status:'active',submissionId:'resume',
    modelSettings:{model:'other::different',reasoningEffort:'high',continueCurrent:true}}});
  assert.deepEqual(calls,['resume',{objective:'原目标',status:'active',tokenBudget:9000}]);
});

test('【测试】employee first goal and continuation use the active profile despite a pending selection',t=>{
  const records=ledger(t);
  const execution=createExecutionTracker({broadcast:()=>{}});
  const employee={id:'e',mainThreadId:'public',runtimeThreadIds:['native'],model:'astra',modelProviderId:'astr',
    reasoningEffort:'medium',pendingModelSettings:{model:'draft',reasoningEffort:'high',modelProviderId:'other'}};
  const events=employeeEvents({records,execution,topicRecords:{finish:()=>{}},broadcast:()=>{},
    registry:{list:()=>[employee],get:()=>employee,require:()=>employee},
    threadEmployees:new Map(),nativeThreads:new Map(),threadClients:new Map(),sendLocks:new Map(),freshThreads:new Map()});
  t.after(()=>{events.close();execution.close()});
  const emit=(method,params)=>events.handleProtocolMessage({method,params:{threadId:'native',...params}});
  emit('thread/goal/updated',{goal:{status:'active'}});
  for (const id of ['first','next']) {
    emit('turn/started',{turn:{id}});
    emit('item/agentMessage/delta',{turnId:id,delta:'ok'});
    emit('turn/completed',{turn:{id,status:'completed'}});
    assert.deepEqual(records.lastSuccess('public'),{model:'astra',reasoningEffort:'medium',modelProviderId:'astr'});
    assert.equal(records.lastSuccess('native'),null);
  }
});
