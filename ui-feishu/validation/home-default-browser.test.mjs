import assert from 'node:assert/strict';
import test from 'node:test';
import fs, { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';
import { createCcSwitchConfigService } from '../../windows/server/cc-switch-config-service.mjs';
import { modelWorkflow } from '../../windows/tests/model-workflow.fixture.mjs';

for (const retry of [false,true]) test(retry ? '全局同步失败后同渠道重新设为默认、重开及研发派工' : '编辑默认配置后首页新建首发和研发派工', {timeout:45000}, async t=>{
  let provider;
  const f=await modelWorkflow(t,undefined,async(options,root)=>{
    const config=createCcSwitchConfigService({database:path.join(root,'cc.db')});
    const baseUrl='https://fixture.invalid';
    const {id}=await config.save({name:'验收渠道',baseUrl,apiKey:'fixture',model:'fixture-a'});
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
  const defaults={providerId:provider,model:provider+'::fixture-a',effort:'medium',archivedProviderIds:['hidden']};
  assert.equal((await f.api('/api/model-defaults',defaults)).status,200);
  const previous=process.env.NEGUS_INSTALL_ROOT;process.env.NEGUS_INSTALL_ROOT=f.root;
  t.after(()=>{if(previous===undefined)delete process.env.NEGUS_INSTALL_ROOT;else process.env.NEGUS_INSTALL_ROOT=previous;});
  await writeFile(path.join(f.root,'runtime/model-routing.json'),JSON.stringify({version:1,channels:[{name:'验收渠道'}]}));
  const vite=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,cacheDir:path.join(f.root,'vite'),
    optimizeDeps:{include:['react/jsx-dev-runtime']},esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:'"fixture"'},resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:0}});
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
    if(u.pathname==='/api/employee/session')return reply({threadId:id,conversationId});
    if(u.pathname==='/api/sessions')return reply([{threadId:id,title,cwd:f.root,source:'codex',model:'',messageCount:0,updatedAt:'2026-11-29T00:00:00.000Z'}]);
    if(/^\/api\/(?:models$|session(?:\/|$)|model-(?:channels|defaults))/.test(u.pathname))
      return route.fulfill({response:await route.fetch({url:f.origin+u.pathname+u.search})});
    return reply({});
  });
  await page.goto('http://127.0.0.1:'+vite.httpServer.address().port+'/?'+new URLSearchParams({thread:id,agent:worker.id,conversationId}));
  const control=page.locator('.chat-composer button[aria-haspopup="dialog"]:visible').first();
  await control.click().catch(async e=>{console.log(await page.locator('body').innerText());throw e;});
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('编辑配置').click();
  await button('操作 验收渠道').click();
  await page.getByRole('menuitem',{name:'编辑',exact:true}).click();
  await page.getByLabel('默认模型',{exact:true}).fill('fixture-b');
  if (retry) {
    const rename=fs.rename;
    const failure=t.mock.method(fs,'rename',async (from,to)=>{
      if(to===path.join(f.root,'runtime/model-defaults.json')){
        failure.mock.restore();
        throw Error('fixture defaults write failure');
      }
      return rename(from,to);
    });
  }
  await button('保存').click();
  if (retry) {
    await page.getByRole('alert').filter({hasText:'全局默认模型同步失败'}).waitFor();
    assert.deepEqual((await f.api('/api/model-defaults')).body,defaults);
    await button('操作 验收渠道').click();
    await page.getByRole('menuitem',{name:'设为默认',exact:true}).click();
    assert(await button('保存').isEnabled(),'同渠道模型 A → B 应允许重试');
    await button('保存').click();
  }
  await page.getByRole('status').filter({hasText:'已保存'}).waitFor();
  await page.locator('dialog[open]').last().getByRole('button',{name:'关闭',exact:true}).click();
  assert.deepEqual((await f.api('/api/model-defaults')).body,{...defaults,model:provider+'::fixture-b'});
  if (retry) {
    await page.reload();
    await control.click();
    await button('编辑配置').click();
    await button('操作 验收渠道').click();
    await page.getByRole('menuitem',{name:'编辑',exact:true}).click();
    assert.equal(await page.getByLabel('默认模型',{exact:true}).inputValue(),'fixture-b');
  }
  const {routeForTask}=await import('../../windows/server/background-tasks/model-policy.mjs');
  const route=await routeForTask(f.providers,{id:'developer'},{},[]);
  assert.equal(route.model,'fixture-b');assert.equal(route.modelProviderId,provider);
  if(retry) return;
  await page.keyboard.press('Escape');
  await button('添加').click();
  await page.getByText('新建对话',{exact:true}).click();
  const draft=page.locator('.chat-composer textarea:visible');
  await draft.fill('首页新建首发验证');await draft.press('Enter');
  for(let i=0;i<200&&!f.controls.starts.length;i++)await delay(25);
  assert.equal(f.controls.starts.length,1,await page.locator('body').innerText());
  const run=f.controls.starts[0];assert.equal(run.provider,provider);assert.equal(run.model,'fixture-b');
  await f.clients.get(provider).finish(run.threadId);
  await page.reload();
  await page.locator('article').getByText('隔离夹具回复',{exact:true}).waitFor();
  assert.equal((await f.api('/api/model-defaults')).body.model,provider+'::fixture-b');
  console.log({sent:run.model,developer:route.model});
});
