import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';
import { createCcSwitchConfigService } from '../../windows/server/models/cc-switch-config-service.mjs';
import { modelWorkflow } from '../../windows/tests/model-workflow.fixture.mjs';

test('员工单聊无成功历史和显式选择：目录 A、B，真实输入框首发 B 并收到回复', {timeout:45000}, async t=>{
  let provider;
  const f=await modelWorkflow(t,undefined,async(options,root)=>{
    const config=createCcSwitchConfigService({database:path.join(root,'cc.db')});
    const baseUrl='https://fixture.invalid';
    const {id}=await config.save({name:'验收渠道',baseUrl,apiKey:'fixture',model:'fixture-b'});
    provider='ccswitch_'+id;
    options.sharedConfig=config;
    await mkdir(options.runtimeRoot,{recursive:true});
    await writeFile(path.join(options.runtimeRoot,'model-catalog.json'),JSON.stringify({[provider]:{
      baseUrl,models:['fixture-a','fixture-b'].map(model=>({id:model,model}))}}));
  },{firstEmployeeSend:true});
  const worker=f.workers[0],employee=f.registry.require(worker.id);
  const id=employee.mainThreadId,conversationId=employee.conversationId;
  const before=await f.api('/api/session?'+new URLSearchParams({threadId:id,conversationId}));
  assert.equal(before.body.messages.length,0);
  assert(!employee.model && !employee.pendingModelSettings);
  assert.equal((await f.api('/api/model-defaults')).body.model,'');
  const vite=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,cacheDir:path.join(f.root,'vite'),
    optimizeDeps:{include:['react/jsx-dev-runtime']},esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:'"fixture"',__PLUGINS__:'[]'},resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:0}});
  t.after(()=>vite.close());await vite.listen();
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
  const browser=await chromium.launch({channel:'chrome'});t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>{window.EventSource=class {readyState=1;constructor(){setTimeout(()=>this.onopen?.(),0);}close(){} };});
  const title='员工隔离窗口';
  await page.route('**/api/**',async route=>{
    const u=new URL(route.request().url()), reply=json=>route.fulfill({json});
    if(!u.pathname.startsWith('/api/'))return route.continue();
    if(u.pathname==='/api/project')return reply({name:'隔离项目',root:f.root,mode:'interactive'});
    if(u.pathname==='/api/project-directory')return reply({projects:[{id:worker.projectKey,kind:'employee',employeeId:worker.id,
      name:worker.name,root:f.root,mainThreadId:id,mainConversationId:conversationId,conversations:[{id,threadId:id,main:true,role:'main',conversationId,title}]}]});
    if(u.pathname==='/api/desktop/workspace')return reply({revision:0,value:u.searchParams.get('key')==='origins'?['user','employee','assistant']:[]});
    if(u.pathname==='/api/dot/briefing')return reply({unreadCount:0,updates:[]});
    if(u.pathname==='/api/group/rooms')return reply({rooms:[]});
    if(u.pathname==='/api/employee/session')return reply({threadId:id,conversationId});
    if(u.pathname==='/api/sessions')return reply([{threadId:id,title,cwd:f.root,source:'codex',model:'',messageCount:0,updatedAt:'2026-11-29T00:00:00.000Z'}]);
    if(/^\/api\/(?:models$|session(?:\/|$)|model-(?:channels|defaults))/.test(u.pathname))
      return route.fulfill({response:await route.fetch({url:f.origin+u.pathname+u.search})});
    return reply({});
  });
  let catalogResponse;page.on('response',r=>{if(new URL(r.url()).pathname==='/api/models')catalogResponse=r;});
  await page.goto('http://127.0.0.1:'+vite.httpServer.address().port+'/?'+new URLSearchParams({thread:id,agent:worker.id,conversationId}));
  const control=page.locator('.chat-composer button[aria-haspopup="dialog"]:visible').first();
  await control.click().catch(async e=>{console.log(await page.locator('body').innerText());throw e;});
  for(let i=0;i<160&&!catalogResponse;i++)await delay(25);
  assert(catalogResponse,await page.locator('body').innerText());
  const catalog=(await catalogResponse.json()).filter(m=>m.modelProviderId===provider);
  assert.deepEqual(catalog.map(m=>[m.model,m.isDefault]),[[provider+'::fixture-a',false],[provider+'::fixture-b',true]]);
  await control.click();
  const draft=page.locator('.chat-composer textarea:visible');
  await draft.fill('员工单聊首发验证');await draft.press('Enter');
  for(let i=0;i<200&&!f.controls.starts.length;i++)await delay(25);
  assert.equal(f.controls.starts.length,1);
  const run=f.controls.starts[0];assert.equal(run.provider,provider);assert.equal(run.model,'fixture-b');
  await f.clients.get(provider).finish(run.threadId);
  await page.reload();
  await page.locator('article').getByText('隔离夹具回复',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('conversationId'),conversationId);
  console.log(JSON.stringify({channel:provider,catalog:catalog.map(m=>[m.model,m.isDefault]),sent:run.model,conversationId,received:'隔离夹具回复'}));
});
