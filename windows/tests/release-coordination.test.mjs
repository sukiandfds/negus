import test from 'node:test';
import http from 'node:http';
import { createTaskKernel } from '../server/tasks/task-kernel.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {extendEmployeeTasks} from '../server/tasks/employee-task-extension.mjs';
import {createFollowUpQueueService} from '../server/follow-up-queue/follow-up-queue-service.mjs';
import {createMaintenanceGate} from '../server/http/maintenance-gate.mjs';
import {randomUUID} from 'node:crypto';

test('two registered tasks release their lanes, one release, two original histories; review, retry and restart', async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'negus-release-fixture-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  // Spawn the adapter in its own process so no import can capture the installation root.
  if (!process.env.NEGUS_COORD_FIXTURE) {
    const env = {...process.env}; delete env.NODE_TEST_CONTEXT;
    const child = execFileSync(process.execPath,['--test',import.meta.filename],{encoding:'utf8',env:{...env,
      NEGUS_COORD_FIXTURE:'1',NEGUS_INSTALL_ROOT:root,NEGUS_SOURCE_ROOT:root,NEGUS_UI_STATE_ROOT:path.join(root,'runtime/ui-feishu')}});
    assert.match(child,/fixture evidence/); console.log(child.split('\n').find(line=>line.includes('fixture evidence'))); return;
  }
  const dir = process.env.NEGUS_INSTALL_ROOT, runtime = path.join(dir,'runtime'), stateRoot=path.join(runtime,'ui-feishu/employee-tasks');
  assert.equal(path.dirname(dir),await fs.realpath(os.tmpdir()));
  assert.match(path.basename(dir),/^negus-release-fixture-/u);
  await fs.mkdir(stateRoot,{recursive:true});
  const git=(...args)=>execFileSync('git',args,{cwd:dir});
  git('init','-q','-b','develop'); await fs.writeFile(path.join(dir,'.gitignore'),'runtime/\nui-feishu/node_modules/\nui-feishu/dist/\n');git('add','.gitignore');
  git('-c','user.name=Fixture','-c','user.email=fixture@localhost','commit','-qm','fixture');
  const key=randomUUID();await fs.writeFile(path.join(runtime,'maintenance-key'),key);
  const {workspace,releaseCommand,advance} = await import('../../scripts/negus-release-request.mjs');
  let extension, releaseOther, failNotification=true;
  const other = await createTaskKernel({stateFile:path.join(runtime,'other.json'),runtime:{
    execute:async (_task,controls)=>{await controls.started({threadId:'other-thread',turnId:'other-turn'});await new Promise(r=>releaseOther=r);return {status:'completed'};}
  },deliver:async()=>({})});
  t.after(()=>other.close());
  const realTask=await other.enqueue({requestKey:'other',lane:'other',agentId:'other',conversationId:'other'});
  await other.waitForStart(realTask.id);
  const gate=createMaintenanceGate({projectRoot:dir,busyReasons:()=>other.hasPendingWork()?['other-task']:extension?.hasPendingWork()?['agentTasks']:[]});
  const web=path.join(runtime,'live');
  async function build(stage,id) {
    await fs.mkdir(path.join(stage,'assets'),{recursive:true});
    await fs.writeFile(path.join(stage,'assets/app.js'),'/*fixture*/');
    await fs.writeFile(path.join(stage,'index.html'),'<script src="/assets/app.js"></script>');
    await fs.writeFile(path.join(stage,'version.json'),JSON.stringify({buildId:id,builtAt:new Date().toISOString()}));
  }
  await build(web,'fixture-before');
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(gate(req,res,url)) return;
    try {res.writeHead(200,{'Content-Type':'application/json'});res.end(await fs.readFile(path.join(web,'version.json')));}
    finally {gate.release(req);}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.close();server.closeAllConnections()});
  process.env.NEGUS_TOKEN=randomUUID();process.env.NEGUS_PORT=String(server.address().port);
  await fs.writeFile(path.join(runtime,'negus-web-demo.json'),JSON.stringify({pid:process.pid,webRoot:web}));
  const releaseDir=path.join(runtime,'releases','fixture-base'),entryScript=path.join(releaseDir,'windows/scripts/remote-room-demo.mjs');
  await fs.mkdir(releaseDir,{recursive:true});await build(path.join(releaseDir,'ui-feishu/dist'),'fixture-before');
  const {sourceInventory}=await import('../../scripts/negus-reviewed-source.mjs');
  await fs.writeFile(path.join(releaseDir,'release.json'),JSON.stringify({source:await sourceInventory()}));
  await fs.writeFile(path.join(runtime,'negus-release-state.json'),JSON.stringify({active:{id:'fixture-base',entryScript,directory:releaseDir}}));
  await fs.writeFile(path.join(runtime,'negus-web-demo.json'),JSON.stringify({pid:process.pid,webRoot:web,entryScript}));
  await fs.mkdir(path.join(dir,'node_modules'));
  const ts=path.join(dir,'ui-feishu/node_modules/typescript/bin'),vite=path.join(dir,'ui-feishu/node_modules/vite/bin');
  await fs.mkdir(ts,{recursive:true});await fs.mkdir(vite,{recursive:true});
  await fs.writeFile(path.join(ts,'tsc'),"const fs=require('node:fs');const f=process.env.NEGUS_INSTALL_ROOT+'/runtime/builds';let n=0;try{n=+fs.readFileSync(f)}catch{};fs.writeFileSync(f,String(n+1));process.exit(n?0:1)");
  await fs.writeFile(path.join(vite,'vite.js'),"const fs=require('node:fs/promises'),path=require('node:path');("+build.toString()+")(process.argv[process.argv.indexOf('--outDir')+1],'fixture-42')");
  const existingFile=path.join(runtime,'negus-restart-job.json');
  const src=path.join(dir,'change.txt');await fs.writeFile(src,'first');
  const scope=await workspace();
  const manifest={...scope,target:'frontend',risk:'low',pending:false,evidence:'fixture control verified'};
  const approval=path.join(runtime,'review.json');
  const stateFile=path.join(stateRoot,'tasks.json'), finish=[];
  const kernel=await createTaskKernel({stateFile,runtime:{execute:async(task,ctl)=>{
    await ctl.started({threadId:task.conversationId,turnId:'turn-'+task.id});
    await new Promise(resolve=>finish.push(resolve));
    return {status:'completed',text:'已完成开发'};
  }},deliver:async()=>{throw Error('fixture transport detached')}});
  const origins=await Promise.all(['a','b'].map(id=>kernel.enqueue({kind:'assignment',requestKey:id,lane:id,
    agentId:'worker',conversationId:'child-'+id,title:'small change',source:{agentId:'owner',threadId:'original-'+id},suppressContinuation:true})));
  await Promise.all(origins.map(o=>kernel.waitForStart(o.id)));
  const save=()=>fs.writeFile(stateFile,JSON.stringify({version:1,tasks:origins,deliveries:[]}));
  await fs.writeFile(approval,JSON.stringify({...manifest,pending:true}));
  await assert.rejects(releaseCommand(['request',origins[0].id,approval]),/待审/);
  await fs.writeFile(approval,JSON.stringify({...manifest,risk:'independent'}));
  await assert.rejects(releaseCommand(['request',origins[0].id,approval]),/独立审核/);
  assert.equal((await releaseCommand(['status'])).requests.length,0);
  await fs.writeFile(approval,JSON.stringify(manifest));
  const receipts=await Promise.all(origins.map(o=>releaseCommand(['request',o.id,approval])));
  assert.ok(receipts.every(r=>r.state==='registered' && r.version===scope.version));
  let selected=scope.version; const job=async()=>(await releaseCommand(['status'])).jobs.find(j=>j.version===selected);
  await advance();assert.match((await job()).reason,/发起任务结束/);
  assert.equal(finish.length,2);finish.forEach(f=>f());
  while(kernel.deliveries().filter(d=>d.state==='failed').length<2) await new Promise(r=>setTimeout(r,5));
  assert.equal(kernel.hasPendingWork(),false);await kernel.close();
  const histories=new Map(origins.map(o=>[o.source.threadId,[]]));
  const execution={getStatus:()=>({active:false,phase:'completed'})};
  const queue=createFollowUpQueueService({stateFile:path.join(runtime,'queue.json'),execution,conversations:{
    sendMessage:async(threadId,text)=>{if(threadId==='original-b' && failNotification) throw Error('fixture offline');
      histories.get(threadId).push({items:[{type:'userMessage',content:[{text}]}]})}},media:{resolveMany:()=>[]},publishThreadEvent:()=>{}});
  const client={request:async(method,{threadId})=>{assert.equal(method,'thread/read');return {thread:{turns:histories.get(threadId)}}}};
  async function open() {
    return extendEmployeeTasks({hasPendingWork:()=>false,close:async()=>{}},{projectRoot:root,projectIdentity:{ list: () => [] },stateRoot,releaseDirectory:path.join(runtime,'release-requests'),
      registry:{list:()=>[],require:id=>({id,name:id})},execution,queue,appServerClient:client,bindings:{bindRuntime:async()=>{},findByRuntimeSession:()=>null}});
  }
  extension=await open();t.after(async()=>{await extension.close();await queue.close()});
  for(const o of origins) await extension.retryDelivery('result:'+o.id);
  assert.equal(extension.hasPendingWork(),false);
  await advance();assert.match((await job()).reason,/other-task/);releaseOther();while(other.hasPendingWork()) await new Promise(r=>setTimeout(r,5));
  await fs.writeFile(existingFile,JSON.stringify({id:'older',phase:'stopping'}));await advance();assert.match((await job()).reason,/older/);await fs.rm(existingFile);
  await fs.writeFile(src,'other');assert.equal((await workspace()).head.split('+')[0],scope.head.split('+')[0]);await advance();assert.match((await job()).reason,/重新核对/);
  assert.equal((await job()).attempts,0);
  const revised=await workspace();await fs.writeFile(approval,JSON.stringify({...manifest,...revised}));
  for(const o of origins) await releaseCommand(['recheck',o.id,approval]);
  selected=revised.version;
  await advance();assert.match((await job()).reason,/下次重试/);
  await advance();const j=await job();assert.equal(j.phase,'verified',j.reason);assert.equal(j.actual.buildId,'fixture-42');assert.equal(j.attempts,2);assert.equal((await fs.readdir(runtime)).filter(n=>n.startsWith('frontend-build-')).length,1);
  const until=async fn=>{const end=Date.now()+3500;while(!fn()){assert.ok(Date.now()<end,'timeout');await new Promise(r=>setTimeout(r,10))}};
  await until(()=>extension.deliveries().some(d=>d.state==='failed') && extension.deliveries().some(d=>d.state==='delivered'));
  failNotification=false;await extension.retryDelivery('result:'+origins[1].id);await until(()=>extension.deliveries().every(d=>d.state==='delivered'));
  await extension.close();extension=await open();await advance();await extension.retryDelivery('result:'+origins[1].id);
  // Inject a supervisor rollback result at the maintenance adapter, including its actual fallback version.
  await extension.close();
  await fs.writeFile(src,'third');const third=await workspace();
  const failed={...origins[0],id:'rollback',state:'running'};origins.push(failed);await save();
  await fs.writeFile(approval,JSON.stringify({...manifest,...third,target:'backend'}));
  await releaseCommand(['request',failed.id,approval]);failed.state='completed';await save();
  selected=third.version;let rollbackCalls=0;
  const fallback={buildId:'fallback-build',releaseId:'old-release'};
  const adapter={inspect:workspace,tasks:async()=>origins,existing:async()=>null,busy:async()=>'',live:async()=>fallback,
    run:async(_batch,mark)=>{rollbackCalls++;await mark({expectedBuild:'broken-build',candidate:'new-release'});return {outcome:'rolled-back'}}};
  await advance(adapter);await advance(adapter);assert.equal(rollbackCalls,1);
  const rolled=await job();assert.equal(rolled.phase,'rolled-back');assert.deepEqual(rolled.actual,fallback);
  for(const o of origins.slice(0,2)) {
    const {thread}=await client.request('thread/read',{threadId:o.source.threadId});
    assert.equal(thread.turns.length,1);const text=thread.turns[0].items[0].content[0].text;
    assert.ok(text.includes(j.id) && text.includes('fixture-42') && text.includes('[Negus任务结果 '+o.id+']'));
  }
  assert.equal((await fs.readdir(runtime)).filter(n=>n.startsWith('frontend-build-')).length,1);
  console.log('fixture evidence: job='+j.id+' preparations=2 publications=1 actual=fixture-42 original-a=1 original-b=1');
});
