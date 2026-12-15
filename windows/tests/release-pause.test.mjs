import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { toolCall } from './fixtures/mcp-call.mjs';
const until = async check => {
  const deadline = Date.now()+3000;
  while (!check()) {
    if (Date.now()>deadline) assert.fail(String(check));
    await new Promise(resolve=>setTimeout(resolve,5));
  }
};

test('automatic release with active employee work', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'negus-pause-'));
  process.env.NEGUS_INSTALL_ROOT = root;
  const { listenRuntimeMcp } = await import('../server/external-assistant/runtime-mcp.mjs');
  const { externalRoutes } = await import('../server/external-assistant/routes.mjs');
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const { extendEmployeeTasks } = await import('../server/tasks/employee-task-extension.mjs');
  const { createExecutionTracker } = await import('../server/execution/execution-tracker.mjs');
  const { createMaintenanceGate, serviceBlockers } = await import('../server/http/maintenance-gate.mjs');
  const common = await import('../../scripts/negus-service-common.mjs');
  assert.equal(common.root,root);
  const {stopWhenIdle,resumeReleaseTasks} = await import('../../scripts/negus-backend.mjs');
  const {restartWithRecovery} = await import('../../scripts/negus-supervisor.mjs');
  const { advance,releaseBlocker } = await import('../../scripts/negus-release-request.mjs');
  const {createConversationMessageRoutes}=await import('../server/conversations/routes/conversation-message-routes.mjs');
  const {createTaskRoutes}=await import('../server/tasks/task-routes.mjs');
  const {publishBuild}=await import('../../scripts/negus-frontend.mjs');
  const {createFollowUpQueueService}=await import('../server/follow-up-queue/follow-up-queue-service.mjs');
  const key = await common.maintenanceKey();
  for (const buildId of ['new','old']) {
    const dir=path.join(root,'dist',buildId);
    await fs.mkdir(path.join(dir,'assets'),{recursive:true});
    await fs.writeFile(path.join(dir,'assets/app.js'),'/*fixture*/');
    await fs.writeFile(path.join(dir,'index.html'),'<script src="/assets/app.js"></script>');
    await common.writeJson(path.join(dir,'version.json'),{buildId,builtAt:new Date().toISOString()});
  }
  for (const mode of ['publish','rollback','cancel','session-stop','abort','completed']) await t.test(mode,async t=>{
    const cancelled=['cancel','session-stop'].includes(mode);
    const stateRoot = path.join(root,mode);
    const listeners = new Set(), starts = [], results = [], resumed = [];
    const main = {id:'main', turns:[{id:'source',status:'inProgress',items:[]}]};
    const worker = {id:'child', turns:[]};
    const execution = createExecutionTracker({broadcast(){}});
    function emit(method,threadId,turn) {
      const event={method,params:{threadId,turn}};
      execution.handleProtocolMessage(event);
      for(const listener of listeners) listener(event);
    }
    emit('turn/started','main',main.turns[0]);
    let tasks,gate,child,opened=0,health=false;
    const client = {
      subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
      async request(method,p) {
        if(method==='thread/start'){opened++;return {thread:worker};}
        if(method==='thread/resume'){resumed.push(p);return {thread:worker};}
        if(method==='thread/read')return {thread:p.threadId==='main'?main:worker};
        if(method==='turn/start'){
          starts.push(p);
          const turn={id:'turn-'+starts.length,status:'inProgress',items:[]};
          worker.turns.push(turn);
          emit('turn/started',p.threadId,turn);
          return {turn};
        }
        if(method==='turn/interrupt'){
          const turn=worker.turns.at(-1);
          assert.equal(p.turnId,turn.id);
          if(mode==='cancel') {
            const stopped=await fetch('http://127.0.0.1:'+cfg.port+'/api/tasks/action',{
              method:'POST',body:JSON.stringify({action:'stop',taskId:child.id})});
            assert.equal(stopped.status,202);
          }
          turn.status=mode==='completed'?'completed':'interrupted';
          emit('turn/completed','child',turn);
        }
        return {};
      }
    };
    const live=path.join(stateRoot,'live');
    const publish=release=>publishBuild(path.join(root,'dist',release.id),live);
    await publish({id:'old'});
    const queue=createFollowUpQueueService({stateFile:path.join(stateRoot,'queue.json'),execution,
      media:{resolveMany:()=>[]},publishThreadEvent:()=>{},conversations:{
        sendMessage:async(threadId,text)=>{
          results.push({threadId,text});
          main.turns[0].items.push({type:'userMessage',content:[{text}]});
        }
      }});
    const external = externalRoutes({ projectRoot: root, conversations: {}, directory: { list: async () => ({ projects: [] }) },
      events: { append: async () => {} } });
    const runtimeMcp = await listenRuntimeMcp(external.runtimeServer);
    t.after(() => runtimeMcp.close());
    const boot=async()=>{
      tasks=await extendEmployeeTasks({hasPendingWork:()=>false,close:async()=>{}},{
        projectRoot:root,projectIdentity:{ list: () => [] },runtimeMcp,stateRoot,execution,appServerClient:client,
        registry:{list:()=>[],require:id=>({id,name:id,projectRoot:root,mainThreadId:'main',conversationId:'direct',reasoningEffort:'high'})},
        modelProviders:{providers:()=>[{id:'deepseek',displayName:'DeepSeek',models:[{model:'deepseek-flash'}]}],
          resolveRoute:r=>r,isProviderConfigured:async()=>true,getClient:async()=>client},
        bindings:{bindRuntime:async()=>{}},registerSession:async()=>{},
        queue
      });
      gate=createMaintenanceGate({projectRoot:root,tasks,busyReasons:auto=>serviceBlockers({execution,agentTasks:tasks,followUpQueue:queue},auto)});
    };
    await boot();
    const server=http.createServer(async(req,res)=>{
      const url=new URL(req.url,'http://localhost');
      if(gate(req,res,url))return;
      if(url.pathname==='/api/session/interrupt'){
        const route=createConversationMessageRoutes({execution,agentTasks:tasks,authorizeAgentThread:async()=>({})});
        try { await route(req,res,url); } finally { gate.release(req); }
        return;
      }
      if(url.pathname==='/api/tasks/action'){
        try { await createTaskRoutes({agentTasks:tasks})(req,res,url); }
        finally { gate.release(req); }
        return;
      }
      gate.release(req);
      res.setHeader('Content-Type',req.url==='/'?'text/html':'application/json');
      if(url.pathname==='/api/version')res.end(await fs.readFile(path.join(live,'version.json')));
      else res.end(JSON.stringify({root,mode:'interactive'}));
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();server.closeAllConnections();await tasks.close();await queue.close();await execution.close();});
    const cfg={port:server.address().port,token:randomUUID(),state:{pid:process.pid}};
    let job=randomUUID();
    const probe=(method='GET')=>common.http(cfg,'/api/maintenance?release='+job,{key,method});
    const auth=tasks.leaderConfig('a')['mcp_servers.negus'];
    const dispatch=async()=>{
      const response=await fetch(auth.url,{method:'POST',headers:{...auth.http_headers,
        accept:'application/json, text/event-stream','content-type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:toolCall('create_background_task',{
          modelProviderId:'deepseek',model:'deepseek-flash',requestId:randomUUID(),title:'长任务',instructions:'延续原工作'})})});
      const body=await response.json();
      assert.equal(response.status,200,JSON.stringify(body));
      assert.ok(body.result,JSON.stringify(body));
      return body.result;
    };
    const accepted = await dispatch();
    assert.equal(accepted.isError, undefined, accepted.content[0]?.text);
    child=JSON.parse(accepted.content[0].text);
    assert.equal(child.startup?.confirmed,true,JSON.stringify(child));
    assert.match(await releaseBlocker(cfg),/execution/);
    assert.equal((await probe('POST')).status,409,'foreground is protected');
    main.turns[0].status='completed';
    emit('turn/completed','main',main.turns[0]);
    await until(()=>tasks.deliveries().some(d=>d.taskId===child.parentTaskId && d.state==='delivered'));
    const operation={type:'mcpToolCall',id:'effect',status:'inProgress'};
    worker.turns[0].items.push(operation,{type:'agentMessage',id:'progress',phase:'commentary',text:'已完成第一步'});
    assert.equal((await probe('POST')).status,409);
    assert.equal(tasks.releaseHold(),'');
    assert.equal(worker.turns[0].status,'inProgress');
    operation.status='completed';
    assert.equal((await probe()).body.busy,false);
    assert.equal(await releaseBlocker(cfg),'');
    assert.equal((await common.http(cfg,'/api/maintenance',{key})).body.busy,true);
    const current=()=>tasks.tasks().find(x=>x.id===child.id);
    const readLive=async()=>{const {buildId}=(await common.http(cfg,'/api/version')).body;return {buildId,releaseId:buildId};};
    await publish({id:'new'});
    assert.equal((await readLive()).buildId,'new');
    assert.equal(worker.turns[0].status,'inProgress','frontend publication does not interrupt');
    await publish({id:'old'});
    const stop=()=>stopWhenIdle(cfg,{releaseId:job,deferBusy:true,beforeStop:async()=>{
      assert.equal((await dispatch()).isError,true);
      if(mode==='abort')throw Error('source changed');
      if(mode==='session-stop'){
        const response=await fetch('http://127.0.0.1:'+cfg.port+'/api/session/interrupt',{
          method:'POST',body:JSON.stringify({threadId:worker.id,conversationId:child.conversationId})});
        assert.equal(response.status,202);
      }
    },stop:async()=>{
      assert.equal(current().state,cancelled?'interrupted':mode==='completed'?'completed':'paused');
      assert.equal(results.length,0);
      await tasks.close();
      cfg.state=null;
    }});
    if(mode==='abort') {
      await assert.rejects(stop,/source changed/);
      assert.equal(tasks.releaseHold(),'');
    } else {
      const run=()=>restartWithRecovery({stop,candidate:{id:'new'},fallback:{id:'old'},
        record:async()=>{},publish,cleanFailed:async()=>tasks.close(),
        launch:async release=>{
          await boot();cfg.state={pid:process.pid};
          assert.equal(tasks.releaseHold(),job);
          await assert.rejects(resumeReleaseTasks(cfg,'another-job'));
          assert.equal(tasks.releaseHold(),job);
          assert.equal(starts.length,1);
          assert.equal((await readLive()).buildId,release.id);
          if(mode==='rollback' && release.id==='new')throw Error('health');
          health=true;
          return {};
        },saveActive:async()=>{assert.ok(health);assert.equal(results.length,0);},
        resume:id=>resumeReleaseTasks(cfg,id)});
      // Two already reviewed and completed origins, one unrelated live handoff.
      const base=path.join(common.runtime,'release-requests');
      const origins=['first','second'].map(taskId=>({taskId,version:mode,target:'backend'}));
      for(const origin of origins) await common.writeJson(path.join(base,'origins',origin.taskId+'.json'),origin);
      let runs=0;
      const adapter={
        inspect:async()=>({version:mode}),tasks:async()=>origins.map(o=>({id:o.taskId,state:'completed'})),
        busy:()=>releaseBlocker(cfg),existing:async()=>null,
        run:async(batch,mark)=>{
          runs++;
          job=batch.id;
          await mark({expectedBuild:'new',candidate:'new'});
          const outcome=await run();
          return {outcome:outcome.state};
        },
        live:readLive
      };
      await advance(adapter);
      await advance(adapter);
      const batch=await common.readJson(path.join(base,'jobs',mode+'.json'));
      assert.equal(batch.phase,mode==='rollback'?'rolled-back':'verified',batch.reason);
      assert.equal(batch.actual.buildId,mode==='rollback'?'old':'new');
      assert.equal(runs,1);
      await resumeReleaseTasks(cfg,job);
    }
    if(!cancelled && mode!=='completed') {
      await until(()=>current()?.runtime.turnId==='turn-2');
      assert.equal(current().releaseHistory[0].operations[0].id,'effect');
      assert.equal(current().releaseHistory[0].lastItemId,'progress');
      assert.equal(resumed[0].model,child.startup.model);
      assert.equal(starts[1].threadId,worker.id);
      assert.equal(starts[1].effort,starts[0].effort);
      assert.match(starts[1].input[0].text,/先核对/);
      assert.equal(results.length,0);
      const last=worker.turns.at(-1);
      last.status='completed';last.items.push({type:'agentMessage',text:'长任务完成'});
      emit('turn/completed',worker.id,last);
    }
    await until(()=>tasks.deliveries().some(d=>d.taskId===child.id&&d.state==='delivered'));
    await tasks.close();await boot();
    assert.equal(opened,1);
    assert.equal(starts.length,cancelled || mode==='completed'?1:2);
    assert.equal(current().state,cancelled?'interrupted':'completed');
    assert.equal(results.length,1);
    assert.equal(results[0].threadId,'main');
    assert.equal(main.turns[0].items.filter(i=>JSON.stringify(i).includes(child.id)).length,1);
  });
});
