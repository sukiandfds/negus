import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createTaskKernel } from '../server/tasks/task-kernel.mjs';
import { assistantTaskOperations, deliverAssistantResult } from '../server/tasks/assistant-work.mjs';
import { createTaskRoutes, sourceTaskRows } from '../server/tasks/task-routes.mjs';
import { invoke } from '../server/external-assistant/invoke.mjs';
import { createProviderConversationStore } from '../server/conversations/provider-conversation-store.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { createAcceptanceWorkspace } from './fixtures/acceptance-workspace.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

test('task lifecycle via development MCP, local executor and temporary history', {timeout:180000},async t=>{
  const f=await createAcceptanceWorkspace();
  const cwd=f.projectRoot;
  const file=join(cwd,'test-history.jsonl');
  await writeFile(file,JSON.stringify({type:'turn_context',payload:{model:'local'}})+'\n');
  const history={getSessionResumeInfo:async threadId=>({path:file,cwd,model:'local',summary:{threadId,cwd,title:'test'}})};
  const store=createProviderConversationStore({current:{},stateFile:join(cwd,'test-routes.json'),
    providers:{getClient:async({modelProviderId})=>modelProviderId},historyFor:()=>history,createStore:()=>history});
  let executions=0;
  const sourceTurn=Promise.withResolvers();
  const kernel=await createTaskKernel({stateFile:join(cwd,'test-ledger.json'),
    runtime:{observe:()=>sourceTurn.promise,async execute(task,controls){
      executions++;
      await controls.started({threadId:randomUUID(),turnId:randomUUID(),modelProviderId:'fixture-provider'});
      if(task.kind==='delegation'){
        if(!controls.signal.aborted) await new Promise(resolve=>controls.signal.addEventListener('abort',resolve,{once:true}));
        return {status:'interrupted'};
      }
      return {status:'completed',text:'read-only proposal '+task.title};
    }},deliver:args=>args.task.kind==='assistant'?deliverAssistantResult(f.events,args.task,args.attempts):{}});
  t.after(async()=>{await kernel.close();await f.close();});
  const registry={require:id=>({id,name:'test employee'})};
  f.tasks={tasks:kernel.list,deliveries:kernel.deliveries,cancelTask:kernel.cancel,...assistantTaskOperations({kernel,registry}),
    registerExistingBackground:store.registerExistingBackground};
  f.conversations.getRecordedProviderForThread=store.getRecordedProviderForThread;
  const source={source:{kind:'conversation'},runtime:{threadId:f.ids.thread}};
  let caller={actor:'fixture-assistant',id:'test-client',threadIds:[f.ids.thread]};
  const server=externalRoutes(f).runtimeServer(async()=>({...caller,runtime:true,revision:'1',nativeTools:true}),{
    allowsHandoff:name=>name==='list_tasks',handoff:args=>({tasks:sourceTaskRows(kernel,args,source)})});
  const client=new Client({name:'task-acceptance',version:'1'});
  t.after(async()=>{await client.close();await server.close();});
  const [left,right]=InMemoryTransport.createLinkedPair();
  await server.connect(left);await client.connect(right);
  const call=async(name,args,fail=false)=>{
    const response=await client.callTool(toolCall(name,name==='list_tasks'?args:{project:f.projectId,...args}));
    const result=JSON.parse(response.content[0].text);
    assert.equal(Boolean(response.isError),fail,name+' '+JSON.stringify(result));
    return result;
  };
  const done=async task=>{
    for(let attempt=0;attempt<100;attempt++){
      const row=(await call('task_get',{task})).task;
      if(row.state==='completed' && row.delivery?.state==='delivered')return row;
      if(attempt===99)assert.fail(JSON.stringify(row));
      await delay(20);
    }
  };
  const input={employee:f.employeeId,brief:'review',requestId:randomUUID()};
  const receipt=await call('repair_task_create',input);
  assert.ok(receipt.startup.confirmed,JSON.stringify(receipt));
  const parent=receipt.task.id;
  const record=await done(parent);
  await t.test('SYS-027/028 proposal only and idempotent receipt',async()=>{
    const diff=await call('repair_diff',{task:parent});
    assert.equal(diff.applyRequested,false);
    assert.equal(diff.proposal,'read-only proposal review');
    assert.equal((await call('repair_task_create',input)).task.id,parent);
  });
  await t.test('TASK-006/012 child, project and source lookup, result delivery',async()=>{
    const child=await call('task_delegate',{...input,requestId:randomUUID(),parent,brief:'child'});
    assert.ok(child.startup.confirmed);
    const row=await done(child.task.id);
    assert.equal(row.parentTaskId,parent);
    assert.equal((await call('task_get',{task:parent})).children[0].id,row.id);
    const list=await call('list_tasks',{taskIds:[row.id,parent,row.id]});
    assert.deepEqual(list.tasks.map(x=>x.id),[row.id,parent]);
    assert.equal(list.tasks[0].result,row.result);
    assert.equal(list.tasks[0].delivery.state,'delivered');
  });
  await t.test('TASK-014 register from recorded provider twice without new execution',async()=>{
    const register=async row=>call('task_register',{requestId:randomUUID(),thread:row.threadId,
      providerRef:row.providerRef,expectedProviderId:row.expectedProviderId??null});
    assert.equal((await register(record)).modelProviderId,record.providerRef);
    const current=(await call('task_get',{task:parent})).task;
    assert.equal(current.expectedProviderId,record.providerRef);
    assert.equal((await register(current)).threadId,record.threadId);
    assert.equal(executions,2);
  });
  for(const actor of ['fixture-assistant','other-employee']) await t.test(actor+' can stop another conversation’s employee task',async()=>{
    if(actor==='other-employee') caller={actor,id:actor,threadIds:['other-main'],dotAgent:actor};
    const agentId=f.employeeId;
    const origin=await kernel.enqueue({kind:'external',agentId,requestKey:randomUUID(),lane:'source',
      conversationId:'employee-main',runtime:{threadId:f.ids.employeeThread,turnId:'source-turn'}});
    const task=await kernel.delegate(origin.id,{agentId,requestId:randomUUID(),conversationId:'employee-task',
      lane:'employee-task',background:true,instructions:'stop fixture',title:'stop fixture',
      source:{threadId:f.ids.employeeThread,agentId,conversationId:'employee-main'}});
    const target={project:f.employeeProject,task:task.id};
    await kernel.waitForStart(task.id);
    assert.equal((await call('task_get',target)).task.state,'running');
    const report=await call('task_report',{...target,text:'received',requestId:randomUUID()});
    assert.equal(report.report.actor.id,'external:'+actor);
    assert.equal((await call('task_stop',target)).task.cancelRequested,true);
    await kernel.waitForStart(task.id);
    sourceTurn.resolve({status:'completed'});
    await kernel.waitForStart(origin.id);
    const web=createTaskRoutes({agentTasks:f.tasks,roomDirectory:f.roomDirectory,multiAgentDirectory:new Map()});
    const row=(await invoke(web,'/api/tasks')).tasks.find(t=>t.id===task.id);
    assert.equal(row.state,'interrupted');
    assert.equal((await call('task_get',target)).task.state,row.state);
  });
});
