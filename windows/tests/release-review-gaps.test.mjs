import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';

// Each case has its own installation root, backend identity, Git repository and HTTP version endpoint.
for (const scenario of ['scope','aba','rollback','rollback-failed','receipt']) test(scenario,async t=>{
  if(!process.env.REVIEW_GAP_CHILD) {
    const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'negus-review-gap-')));
    t.after(()=>fs.rm(root,{recursive:true,force:true}));
    const env={...process.env,REVIEW_GAP_CHILD:scenario,NEGUS_INSTALL_ROOT:root,NEGUS_SOURCE_ROOT:root,NEGUS_UI_STATE_ROOT:path.join(root,'runtime/ui-feishu')};
    delete env.NODE_TEST_CONTEXT;
    try {
      const out=execFileSync(process.execPath,['--test','--test-name-pattern=^'+scenario+'$',import.meta.filename],{env,encoding:'utf8'});
      console.log(out.split('\n').find(l=>l.includes('EVIDENCE')));
    } catch(e) {throw Error(e.stdout?.toString()||e.message);}
    return;
  }
  const root=process.env.NEGUS_INSTALL_ROOT;
  assert.equal(path.dirname(root),await fs.realpath(os.tmpdir()));assert.match(path.basename(root),/^negus-review-gap-/);
  const {writeJson,readJson}=await import('../../scripts/negus-service-common.mjs');
  const {sourceInventory}=await import('../../scripts/negus-reviewed-source.mjs');
  const {workspace,submit,advance,releaseCommand}=await import('../../scripts/negus-release-request.mjs');
  const runtime=path.join(root,'runtime'), web=path.join(runtime,'web'), dir=path.join(runtime,'releases','A');
  const stateRoot=path.join(runtime,'ui-feishu/employee-tasks'), taskFile=path.join(stateRoot,'tasks.json');
  const file=async(name,data)=>{const p=path.join(root,name);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,data);};
  const git=(...args)=>execFileSync('git',args,{cwd:root});
  git('init','-q','-b','develop');
  await file('.gitignore','runtime/\nnode_modules/\n'); await file('windows/server/example.mjs','running backend');
  await file('ui-feishu/src/page.txt','old');
  git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','running');
  const base=await sourceInventory();
  const version=id=>({buildId:id,builtAt:new Date().toISOString()});
  await writeJson(path.join(dir,'release.json'),{source:base});
  await writeJson(path.join(dir,'ui-feishu/dist/version.json'),version('live-A'));
  await file('runtime/web/index.html','<script src="/assets/app.js"></script>');await file('runtime/web/assets/app.js','old');
  await writeJson(path.join(web,'version.json'),version('live-A'));
  const entryScript=path.join(dir,'windows/scripts/remote-room-demo.mjs');
  await writeJson(path.join(runtime,'negus-release-state.json'),{active:{id:'A',directory:dir,entryScript}});
  let rejected=false;
  const server=http.createServer(async(req,res)=>{
    res.writeHead(200,{'content-type':'application/json'});
    if(req.url==='/api/maintenance') return res.end(JSON.stringify({root,pid:process.pid,protocol:1,busy:false}));
    const v=await readJson(path.join(web,'version.json'));
    if(scenario.startsWith('rollback') && v.buildId==='approved') {rejected=true;return res.end(JSON.stringify(version('incorrect-candidate')));}
    res.end(JSON.stringify(rejected && scenario==='rollback-failed' ? version('other-live') : v));
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>{server.close();server.closeAllConnections()});
  process.env.NEGUS_TOKEN=randomUUID();process.env.NEGUS_PORT=String(server.address().port);
  await writeJson(path.join(runtime,'negus-web-demo.json'),{entryScript,pid:process.pid,webRoot:web});
  if(scenario==='scope') {
    await file('windows/server/example.mjs','committed but not running');
    git('add','windows');git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','pending');
  }
  await file('ui-feishu/src/page.txt','approved');
  const scope=await workspace();
  const manifest={...scope,target:'frontend',risk:'low',pending:false,evidence:'fixture acceptance'};
  const tasks=['a','b'].map(id=>({id,agentId:'worker',conversationId:'child-'+id,kind:'delegation',title:'release',
    source:{threadId:'original-'+id,agentId:'owner'},runtime:{threadId:'child-'+id},state:'running',suppressContinuation:true}));
  await writeJson(taskFile,{version:1,tasks,deliveries:[]});
  if(scenario==='scope') {
    assert.deepEqual(scope.files,['ui-feishu/src/page.txt','windows/server/example.mjs']);
    await assert.rejects(submit('a',manifest),/后端/);
    console.log('EVIDENCE live-A -> committed windows/server/example.mjs + dirty ui-feishu/src/page.txt; frontend rejected');return;
  }
  await fs.mkdir(path.join(root,'node_modules'));
  await file('ui-feishu/node_modules/typescript/bin/tsc','');
  // During the build, change and restore the installed checkout. Vite must only see the frozen tree.
  await file('ui-feishu/node_modules/vite/bin/vite.js',`const fs=require('node:fs'),p=require('node:path');
    const checkout=p.join(process.env.NEGUS_INSTALL_ROOT,'ui-feishu/src/page.txt'), stage=process.argv[process.argv.indexOf('--outDir')+1];
    fs.writeFileSync(checkout,'temporary');try{
    const observed=fs.readFileSync('src/page.txt','utf8');fs.mkdirSync(p.join(stage,'assets'),{recursive:true});
    fs.writeFileSync(p.join(stage,'assets/app.js'),observed);fs.writeFileSync(p.join(stage,'index.html'),'<script src="/assets/app.js"></script>');
    fs.writeFileSync(p.join(stage,'version.json'),JSON.stringify({buildId:observed,builtAt:new Date().toISOString()}))
    }finally{fs.writeFileSync(checkout,'approved')}`);
  if (scenario === 'receipt') {
    const cli = path.resolve(import.meta.dirname, '../../scripts/negus.mjs');
    const rebuild = () => promisify(execFile)(process.execPath, [cli, 'rebuild', '--follow'], { timeout: 15000 });
    const [scheduled, published] = (await rebuild()).stdout.trim().split('\n').map(line => JSON.parse(line));
    assert.ok(scheduled.jobId);
    assert.equal(published.jobId, scheduled.jobId);
    assert.equal(published.state, 'published');
    assert.equal(published.version.buildId, 'approved');
    await file('ui-feishu/node_modules/typescript/bin/tsc','process.exit(2)');
    await assert.rejects(rebuild(), error => {
      const [next, failed] = error.stdout.trim().split('\n').map(line => JSON.parse(line));
      assert.notEqual(next.jobId, scheduled.jobId);
      assert.equal(failed.jobId, next.jobId);
      return failed.state === 'failed';
    });
    assert.equal((await readJson(path.join(web,'version.json'))).buildId,'approved');
    assert.equal(await readJson(path.join(runtime,'negus-service-operation.lock')), null);
    assert.equal((await readJson(path.join(runtime,'negus-frontend-result.json'))).state, 'failed');
    console.log('EVIDENCE rebuild --follow matched job, failed typecheck preserved approved release');
    return;
  }
  await Promise.all(tasks.map(task=>submit(task.id,manifest)));
  tasks.forEach(task=>Object.assign(task,{state:'completed',result:'开发结束'}));
  await writeJson(taskFile,{version:1,tasks,deliveries:tasks.map(task=>({taskId:task.id,id:'result:'+task.id,state:'pending',attempts:0}))});
  await advance();
  const [job]=(await releaseCommand(['status'])).jobs;
  if(scenario==='aba') {
    assert.equal(job.phase,'verified',job.reason);assert.equal(await fs.readFile(path.join(web,'assets/app.js'),'utf8'),'approved');
    assert.deepEqual((await workspace()).files,[]);
    console.log('EVIDENCE transient=temporary restored=approved built=approved HTTP=approved');return;
  }
  const phase=scenario==='rollback'?'rolled-back':'rollback-failed', live=scenario==='rollback'?'live-A':'other-live';
  assert.equal(job.phase,phase,job.reason);assert.equal(job.actual.buildId,live);
  const {extendEmployeeTasks}=await import('../server/tasks/employee-task-extension.mjs');
  const {createFollowUpQueueService}=await import('../server/follow-up-queue/follow-up-queue-service.mjs');
  const histories=new Map(tasks.map(task=>[task.source.threadId,[]]));
  const execution={getStatus:()=>({active:false,phase:'completed'})};
  const queue=createFollowUpQueueService({stateFile:path.join(runtime,'queue.json'),execution,conversations:{sendMessage:async(id,text)=>histories.get(id).push({items:[{type:'userMessage',content:[{text}]}]})},media:{resolveMany:()=>[]},publishThreadEvent:()=>{}});
  const client={request:async(method,{threadId})=>{assert.equal(method,'thread/read');return {thread:{turns:histories.get(threadId)}}}};
  const ext=await extendEmployeeTasks({close:async()=>{}},{projectRoot:root,projectIdentity:{ list: () => [] },stateRoot,releaseDirectory:path.join(runtime,'release-requests'),registry:{list:()=>[],require:id=>({id,name:id})},execution,queue,appServerClient:client,bindings:{bindRuntime:async()=>{},findByRuntimeSession:()=>null}});
  try {
    const end=Date.now()+3500;while(!ext.deliveries().every(d=>d.state==='delivered')) {assert.ok(Date.now()<end);await new Promise(r=>setTimeout(r,10));}
    for(const task of tasks) {
      const {thread}=await client.request('thread/read',{threadId:task.source.threadId});assert.equal(thread.turns.length,1);
      const text=thread.turns[0].items[0].content[0].text;
      for(const value of [job.id,job.reason,'实际运行版本：'+live]) assert.ok(text.includes(value),text);
    }
  } finally {await ext.close();await queue.close();}
  console.log('EVIDENCE '+job.phase+' HTTP='+live+' original-a=1 original-b=1');
});
