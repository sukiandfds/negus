import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const old=path.resolve(import.meta.dirname,'../../runtime/releases/1797070241695-e21b1bb0');
const employee=pathToFileURL(path.join(old,'ui-feishu/server/employee-task-extension.mjs')).href;
const until=async f=>{
  const end=Date.now()+3000;
  while(!f()){assert.ok(Date.now()<end,String(f));await new Promise(r=>setTimeout(r,10));}
};

// Run the second boot in a fresh interpreter so the first boot's import hooks
// and module cache cannot mask a lost compatibility preload.
async function reopenQueued() {
  const [, , employeeUrl, stateRoot, history] = process.argv;
  const {extendEmployeeTasks} = await import(employeeUrl);
  const {createFollowUpQueueService} = await import(new URL('../server/follow-up-queue/follow-up-queue-service.mjs',employeeUrl));
  const worker=JSON.parse(history), source={turns:[]}, starts=[], resumes=[];
  const execution={getStatus:()=>({active:false,phase:'completed'})};
  const queue=createFollowUpQueueService({stateFile:stateRoot+'/queue.json',execution,
    media:{resolveMany:()=>[]},publishThreadEvent(){},conversations:{async sendMessage(id,text){
      if(id!=='source')throw Error('wrong source');
      source.turns.push({items:[{type:'userMessage',content:[{text}]}]});
    }}});
  const client={subscribe:()=>()=>{},async request(method,p){
    if(method==='thread/read')return {thread:p.threadId==='source'?source:worker};
    if(method==='thread/resume'){resumes.push({model:p.model});return {thread:worker};}
    if(method==='turn/start'){
      starts.push({threadId:p.threadId,input:p.input,effort:p.effort});
      return {turn:{id:'after',status:'completed',items:[{type:'agentMessage',text:'完成续办'}]}};
    }
    throw Error(method);
  }};
  const tasks=await extendEmployeeTasks({hasPendingWork:()=>false,close:async()=>{}},{
    stateRoot,execution,queue,bindings:{bindRuntime:async()=>{}},registerSession:async()=>{},
    registry:{list:()=>[],require:id=>({id,name:id,projectRoot:stateRoot})},
    modelProviders:{resolveRoute:r=>r,getClient:async()=>client}
  });
  try {
    const deadline=Date.now()+3000;
    while(!tasks.deliveries().some(d=>d.state==='delivered')){
      if(Date.now()>deadline)throw Error('missing delivery');
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    console.log(JSON.stringify({starts,resumes,source}));
  } finally {await tasks.close();await queue.close();}
}

test('legacy handover and final operation checkpoint', async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'negus-transition-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  process.env.NEGUS_INSTALL_ROOT=root;
  process.env.NEGUS_UI_STATE_ROOT=path.join(root,'runtime/ui-feishu');
  const common=await import('../../scripts/negus-service-common.mjs');
  assert.equal(common.root,root);
  const key=await common.maintenanceKey();
  const {stopWhenIdle,resumeReleaseTasks,legacyTaskOptions}=await import('../../scripts/negus-backend.mjs');
  const {releaseBlocker,advance}=await import('../../scripts/negus-release-request.mjs');
  const {restartWithRecovery}=await import('../../scripts/negus-supervisor.mjs');
  const oldGate=await import(path.join(old,'windows/server/http/maintenance-gate.mjs'));
  const original=await import(employee+'?original');
  const current=await import('../server/tasks/employee-task-extension.mjs');
  const modern=await import('../server/http/maintenance-gate.mjs');
  const bridge=await import('../../scripts/negus-legacy-task-bridge.mjs');
  const {createFollowUpQueueService}=await import('../server/follow-up-queue/follow-up-queue-service.mjs');
  const entry=path.join(old,'windows/scripts/remote-room-demo.mjs');
  const job=randomUUID();
  const directory=path.join(common.runtime,'releases/test-candidate');
  const candidate={directory,entryScript:path.join(directory,'windows/scripts/remote-room-demo.mjs')};
  for(const name of ['scripts/negus-legacy-task-bridge.mjs','ui-feishu/kernel/task-kernel.mjs',
    'ui-feishu/kernel/native-task-runtime.mjs','windows/server/http/request-utils.mjs',
    'windows/server/execution/protocol.mjs','windows/server/model-execution-records.mjs','windows/server/message-identity.mjs']){
    await fs.mkdir(path.dirname(path.join(directory,name)),{recursive:true});
    await fs.copyFile(path.resolve(import.meta.dirname,'../..',name),path.join(directory,name));
  }
  const dist=path.join(directory,'ui-feishu/dist');
  await fs.mkdir(path.join(dist,'assets'),{recursive:true});
  await fs.writeFile(path.join(dist,'assets/test.js'),'');
  await fs.writeFile(path.join(dist,'index.html'),'<script src="/assets/test.js"></script>');
  await common.writeJson(path.join(dist,'version.json'),{buildId:'test',builtAt:new Date().toISOString()});
  const hash=createHash('sha256');
  async function walk(dir=''){
    for(const name of (await fs.readdir(path.join(directory,dir))).sort()){
      const relative=path.join(dir,name), file=path.join(directory,relative);
      hash.update(relative+'\0');
      if((await fs.stat(file)).isDirectory())await walk(relative);else hash.update(await fs.readFile(file));
    }
  }
  await walk();
  await common.writeJson(path.join(directory,'release.json'),{verifiedAt:new Date().toISOString(),digest:hash.digest('hex')});
  await common.writeJson(path.join(common.runtime,'negus-restart-job.json'),{id:job,candidate,fallback:{entryScript:entry}});
  let gate, tasks, requestHandler;
  const server=http.createServer((req,res)=>{
    if(requestHandler)return requestHandler(req,res);
    if(gate(req,res,new URL(req.url,'http://localhost')))return;
    gate.release(req);
    res.setHeader('Content-Type',req.url==='/'?'text/html':'application/json');
    res.end(JSON.stringify({root,mode:'interactive'}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>{server.close();server.closeAllConnections();});
  const cfg={port:server.address().port,state:{pid:process.pid},token:randomUUID()};
  const api=(method='GET',suffix='')=>common.http(cfg,'/api/maintenance'+suffix,{key,method});
  for(const scenario of ['initial','raw-rollback','unknown','lagging','rollback','stop','session-stop','receipt-stop','queued-reopen'])await t.test(scenario,async t=>{
    requestHandler=null;
    const stateRoot=path.join(root,scenario);
    const file=path.join(stateRoot,'tasks.json');
    const read=()=>common.readJson(file);
    const turn={id:'before',status:'inProgress',items:[{type:'agentMessage',id:'progress',phase:'commentary',text:'第一步完成'}]};
    const worker={id:'thread',turns:[turn]},source={id:'source',turns:[]};
    const listeners=new Set(),starts=[],resumes=[];
    const complete=()=>{for(const fn of listeners)fn({method:'turn/completed',params:{threadId:worker.id,turn}});};
    const client={subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},async request(method,p){
      if(method==='thread/read'){
        const thread=structuredClone(p.threadId==='source'?source:worker);
        if(scenario==='lagging' && thread.id==='thread' && turn.status==='interrupted' && !turn.visible)
          thread.turns[0].items=thread.turns[0].items.filter(item=>item.id!=='late');
        return {thread};
      }
      if(method==='turn/interrupt'){
        assert.equal((await read()).tasks[0].pauseIntent.operations.length,0);
        turn.items.push({type:'mcpToolCall',id:'late',status:['unknown','receipt-stop'].includes(scenario)?'inProgress':'completed'});
        turn.status='interrupted';complete();return {};
      }
      if(method==='thread/resume'){resumes.push(p);return {thread:worker};}
      if(method==='turn/start'){
        starts.push(p);
        const next={id:'after',status:'completed',items:[{type:'agentMessage',text:'完成续办'}]};
        worker.turns.push(next);return {turn:next};
      }
      throw Error(method);
    }};
    const task={id:'same',kind:'delegation',state:'running',lane:'lane',agentId:'a',background:true,
      conversationId:'task',instructions:'原任务',suppressContinuation:true,updatedAt:new Date().toISOString(),
      runtime:{threadId:'thread',turnId:'before',modelProviderId:'provider',model:'model-A',reasoningEffort:'high'},
      source:{agentId:'owner',threadId:'source'}};
    const state={version:1,tasks:[task],deliveries:[]};
    if(scenario==='raw-rollback'){
      turn.status='interrupted';task.state='paused';state.releaseHold=job;
      task.resume={job,threadId:'thread',turnId:'before',operations:[]};
    }
    await common.writeJson(file,state);
    const execution={getStatus:()=>({active:false,phase:'completed'})};
    const queue=createFollowUpQueueService({stateFile:path.join(stateRoot,'queue.json'),execution,
      media:{resolveMany:()=>[]},publishThreadEvent(){},conversations:{async sendMessage(id,text){
        assert.equal(id,'source');source.turns.push({items:[{type:'userMessage',content:[{text}]}]});
      }}});
    async function boot(service,protocol){
      tasks=await service.extendEmployeeTasks({hasPendingWork:()=>false,close:async()=>{}},{
        stateRoot,execution,queue,appServerClient:client,bindings:{bindRuntime:async()=>{}},registerSession:async()=>{},
        registry:{list:()=>[],require:id=>({id,name:id,projectRoot:root})},
        modelProviders:{resolveRoute:r=>r,getClient:async()=>client}
      });
      gate=protocol.createMaintenanceGate({projectRoot:root,tasks,busyReasons:auto=>
        modern.serviceBlockers({agentTasks:tasks,followUpQueue:queue},auto)});
    }
    t.after(async()=>{await tasks.close();await queue.close();});
    const delivered=()=>tasks.deliveries().some(d=>d.state==='delivered');
    if(scenario==='initial'||scenario==='raw-rollback'){
      await boot(original,oldGate);
      if(scenario==='raw-rollback'){
        await until(delivered);
        assert.equal(tasks.tasks()[0].state,'interrupted');
        assert.equal(starts.length,0);
        assert.equal((await api('DELETE','?release='+job)).body.release,undefined);
        return;
      }
      await until(()=>tasks.tasks()[0].state==='running');
      assert.equal(await legacyTaskOptions(entry,file),null);
      assert.match(await releaseBlocker(cfg),/首次切换/);
      assert.equal((await api('POST')).status,409);
      let switched=0;
      const handover=()=>stopWhenIdle(cfg,{releaseId:job,deferBusy:true,stop:async()=>{switched++;cfg.state=null;}});
      await assert.rejects(handover,/首次切换/);
      assert.equal(switched,0);assert.equal(turn.status,'inProgress');
      turn.status='completed';complete();await until(delivered);
      assert.equal(source.turns.length,1);
      assert.equal(await handover(),null);
      assert.equal(switched,1);cfg.state={pid:process.pid};
      return;
    }
    await boot(current,modern);
    await until(()=>tasks.tasks()[0].state==='running');
    if(scenario==='receipt-stop'){
      assert.equal((await api('POST','?release='+job)).status,409);
      assert.equal(tasks.releaseHold(),'');
      assert.equal((await read()).tasks[0].resume.verificationPending,true);
      const {createRequestHandler}=await import('../server/http/request-handler.mjs');
      requestHandler=createRequestHandler({token:cfg.token,projectRoot:root,agentTasks:tasks,execution,
        realtime:{broadcast(){}},followUpQueue:queue,conversations:{getGoal:async()=>({})},
        agentConversationStore:{resolve:async()=>({runtimeSessionId:'thread',conversationKind:'task'})}});
      const stopped=await fetch('http://127.0.0.1:'+cfg.port+'/api/session/interrupt',{method:'POST',
        headers:{Cookie:'codex_demo_token='+cfg.token},body:JSON.stringify({threadId:'thread',conversationId:'task'})});
      assert.equal(stopped.status,202,await stopped.text());
      const saved=(await read()).tasks[0];
      assert.equal(saved.cancelRequested,true);
      assert.equal(saved.state,'interrupted');
      turn.items.at(-1).status='completed';
      await tasks.reconcileTask('same');await until(delivered);
      await tasks.close();await boot(current,modern);
      assert.equal(tasks.tasks()[0].cancelRequested,true);
      assert.equal(starts.length,0);
      assert.equal(source.turns.length,1);
      return;
    }
    if(['unknown','lagging'].includes(scenario)){
      const base=path.join(common.runtime,'release-requests');
      await common.writeJson(path.join(base,'origins/a.json'),{taskId:'a',version:scenario,target:'backend'});
      await advance({inspect:async()=>({version:scenario}),tasks:async()=>[{id:'a',state:'completed'}],
        existing:async()=>null,busy:()=>releaseBlocker(cfg),run:async batch=>{
          await stopWhenIdle(cfg,{releaseId:batch.id,deferBusy:true,stop:async()=>assert.fail('early stop')});
          return {outcome:'started'};
        }});
      const batch=await common.readJson(path.join(base,'jobs',scenario+'.json'));
      assert.equal(batch.phase,'waiting',batch.reason);
      const pending=(await read()).tasks[0];
      if(scenario==='lagging')assert.deepEqual(pending.resume.missing,['late']);
      else assert.equal(pending.resume.operations[0].id,'late');
      assert.equal(pending.resume.verificationPending,true);
      assert.equal(starts.length,0);assert.equal(source.turns.length,0);
      await tasks.reconcileTask('same');assert.equal(starts.length,0);
      turn.visible=true;turn.items.at(-1).status='completed';
      await tasks.reconcileTask('same');await until(delivered);
      assert.equal((await read()).tasks[0].releaseHistory[0].operations[0].id,'late');
      assert.equal(starts.length,1);assert.equal(source.turns.length,1);
      return;
    }
    const hook=await bridge.installLegacyBridge(old,job);
    t.after(()=>hook.deregister());
    const legacy=await import(employee);
    let healthy=false, closing;
    const outcome=await restartWithRecovery({candidate:{id:'bad'},fallback:{id:'legacy'},
      stop:async()=>{
        const r=await api('POST','?release='+job);
        assert.equal(r.status,200,JSON.stringify(r.body));
        const paused=(await read()).tasks[0];
        assert.deepEqual(paused.resume.operations,[{id:'late',type:'mcpToolCall',status:'completed'}]);
        assert.equal(paused.resume.lastItemId,'late');
        await tasks.close();return job;
      },record:async()=>{},publish:async()=>{},cleanFailed:async()=>{},
      launch:async release=>{
        if(release.id==='bad')throw Error('candidate failed');
        const options=await legacyTaskOptions(entry,file);
        assert.equal(options.held,job);
        // Preload the exact selected module in an isolated interpreter. The old entry is argv data only.
        const loaded=execFileSync(process.execPath,['--import',options.bridge,'--input-type=module','-e',
          "import {registerHooks} from 'node:module';const mod=await import(process.argv[2]);console.log(typeof mod.extendEmployeeTasks,typeof registerHooks,process.env.NEGUS_LEGACY_HOLD===undefined)",
          entry,employee],{encoding:'utf8',env:{...process.env,NEGUS_LEGACY_HOLD:options.held}});
        assert.match(loaded,/function function true/);
        await boot(legacy,oldGate);
        const {createRequestHandler}=await import(path.join(old,'windows/server/request-handler.mjs'));
        requestHandler=createRequestHandler({token:cfg.token,projectRoot:root,agentTasks:tasks,execution,
          realtime:{broadcast(){}},followUpQueue:queue,roomDirectory:{create(){}}});
        assert.equal((await common.http(cfg,'/api/maintenance?release='+job,{method:'DELETE'})).status,403);
        assert.equal((await api('DELETE','?release=wrong')).status,409);
        assert.equal((await api()).body.taskPause,undefined);
        assert.equal(tasks.tasks()[0].state,'paused');
        assert.equal(starts.length,0);
        if(scenario==='session-stop'){
          const stopped=await fetch('http://127.0.0.1:'+cfg.port+'/api/session/interrupt',{method:'POST',
            headers:{Cookie:'codex_demo_token='+cfg.token},body:JSON.stringify({threadId:'thread',conversationId:'task'})});
          assert.equal(stopped.status,202);
        }
        if(scenario==='stop'){
          const stopped=await fetch('http://127.0.0.1:'+cfg.port+'/api/tasks/action',{method:'POST',
            headers:{Cookie:'codex_demo_token='+cfg.token},body:JSON.stringify({action:'stop',taskId:'same'})});
          assert.equal(stopped.status,202);
        }
        if(scenario==='queued-reopen'){
          const off=tasks.onTaskCommit(()=>{
            if(tasks.tasks()[0].state!=='queued')return;
            off();
            closing=tasks.close();
          });
        }
        healthy=true;return {};
      },saveActive:async()=>assert.ok(healthy),resume:id=>resumeReleaseTasks(cfg,id)});
    assert.equal(outcome.state,'rolled-back');
    if(scenario==='queued-reopen'){
      await closing;
      const saved=await read();
      assert.equal(saved.releaseHold,undefined);
      assert.equal(saved.tasks[0].state,'queued');
      assert.equal(starts.length,0);
      const options=await legacyTaskOptions(entry,file);
      assert.equal(options?.held,job);
      await queue.close();
      const output=execFileSync(process.execPath,['--import',options.bridge,'--input-type=module','-e',
        'await ('+reopenQueued.toString()+')()',entry,employee,stateRoot,JSON.stringify(worker)],
        {encoding:'utf8',timeout:6000,env:{...process.env,NEGUS_LEGACY_HOLD:options.held}});
      const second=JSON.parse(output.trim().split('\n').at(-1));
      starts.push(...second.starts);resumes.push(...second.resumes);source.turns.push(...second.source.turns);
      assert.equal(await legacyTaskOptions(entry,file),null);
      await boot(original,oldGate);
      assert.equal((await read()).tasks[0].releaseHistory[0].resumedTurnId,'after');
    } else await resumeReleaseTasks(cfg,job);
    await until(delivered);
    assert.equal(starts.length,scenario.endsWith('stop')?0:1);
    if(scenario==='rollback'||scenario==='queued-reopen'){
      assert.equal(starts[0].threadId,'thread');assert.equal(resumes[0].model,'model-A');
      assert.equal(starts[0].effort,'high');assert.match(starts[0].input[0].text,/已完成的操作不要重复/);
      assert.equal((await read()).tasks[0].releaseHistory[0].operations[0].id,'late');
    }
    assert.equal(tasks.tasks()[0].id,'same');
    assert.equal(tasks.tasks()[0].state,scenario.endsWith('stop')?'interrupted':'completed');
    assert.equal(source.turns.length,1);
    assert.match(JSON.stringify(source.turns),/Negus任务结果 same/);
  });
});
