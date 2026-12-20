import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { modelWorkflow } from '../../windows/tests/model-workflow.fixture.mjs';

test('Chrome: ordinary continue and employee direct send reuse the public window, including retry and reload', { timeout: 60000 }, async t => {
  const f=await modelWorkflow(t);
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
  const vite=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,
    esbuild:{jsx:'automatic'}, define:{__APP_BUILD_ID__:JSON.stringify('fixture-direct-handoff'),__PLUGINS__:'[]'},
    resolve:{dedupe:['react','react-dom']}, server:{host:'127.0.0.1',port:0,strictPort:false}});
  t.after(()=>vite.close());
  await vite.listen();
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  t.after(()=>browser.close());
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  const worker=f.workers[0], employee=f.registry.require(worker.id);
  for(const isEmployee of [false,true]){
    const context=await browser.newContext({viewport:{width:1280,height:900}});
    const page=await context.newPage();
    let allow;
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>console.log('browser error',error.stack));
    page.on('console',m=>{if(m.type()==='error')console.log('chrome console',m.text());});
    page.on('response',r=>{if(r.status()>=400&& !r.url().includes('/api/'))console.log('chrome HTTP',r.status(),r.url());});
    page.on('requestfailed',r=>console.log('chrome request',r.failure()?.errorText,r.url()));
    try{
      const id=isEmployee?employee.mainThreadId:f.ordinaryId;
      const label=isEmployee?'员工':'普通';
      const title=label+'隔离窗口';
      const summary={threadId:id,title,cwd:f.root,source:'codex',model:'fixture-a',messageCount:4,updatedAt:'2026-11-29T00:00:00.000Z'};
      const params=new URLSearchParams({thread:id,...(isEmployee&&{agent:worker.id,conversationId:employee.conversationId})});
      const submissions=[];
      const modelPosts=[];
      await page.context().addInitScript(()=>{window.EventSource=class { readyState=1; constructor(){setTimeout(()=>this.onopen?.(),0);} close(){} };});
      await page.context().route('**/api/**',async route=>{
        const request=route.request(), url=new URL(request.url());
        if(!url.pathname.startsWith('/api/'))return route.continue();
        const reply=(json,status=200)=>route.fulfill({json,status});
        if(url.pathname==='/api/project')return reply({name:'隔离项目',root:f.root,mode:'interactive'});
        if(url.pathname==='/api/project-directory')return reply({projects:isEmployee?[{id:worker.projectKey,kind:'employee',
          employeeId:worker.id,name:worker.name,root:f.root,mainThreadId:id,mainConversationId:employee.conversationId,
          conversations:[{id,threadId:id,main:true,role:'main',conversationId:employee.conversationId,title}]}]:[]});
        if(url.pathname==='/api/employee/session')return reply({threadId:id,conversationId:employee.conversationId});
        if(url.pathname==='/api/sessions')return reply([summary]);
        if(url.pathname==='/api/models')return reply([
          {model:'fixture-a',displayName:'fixture-a',modelProviderId:'current',providerDisplayName:'A',supportedReasoningEfforts:[{reasoningEffort:'high',description:'high'}],defaultReasoningEffort:'high'},
          {model:'ccswitch_b::fixture-b',displayName:'fixture-b',modelProviderId:'ccswitch_b',providerDisplayName:'B',supportedReasoningEfforts:[{reasoningEffort:'high',description:'high'}],defaultReasoningEffort:'high'},
        ]);
        if(url.pathname==='/api/session/provider-copy')return reply({error:'unexpected copy'},409);
        if(url.pathname==='/api/session/model' && request.method()==='POST')modelPosts.push(request.postDataJSON());
        if(url.pathname==='/api/session/message' && request.method()==='POST'){
          submissions.push(request.postDataJSON());

        }
        if(/^\/api\/(session(?:\/|$)|model-(?:channels|defaults))/.test(url.pathname)){
          const result=await route.fetch({url:f.origin+url.pathname+url.search});
          return route.fulfill({response:result});
        }
        if(url.pathname==='/api/dot/briefing')return reply({unreadCount:0,updates:[]});
        if(url.pathname==='/api/group/rooms')return reply({rooms:[]});
        if(url.pathname==='/api/desktop/workspace')return reply({revision:0,value:url.searchParams.get('key')==='origins'?['user','employee','assistant']:[]});
        return reply({});
      });
      await page.goto(origin+'/?'+params);
      await page.locator('article').getByText(label+'原中途回复',{exact:true}).waitFor().catch(async error=>{console.log((await page.locator('body').innerText()).slice(0,2400));throw error;});
      const models=page.getByRole('dialog',{name:'模型设置'});
      const modelButton=page.locator('.chat-composer button[aria-haspopup="dialog"]:visible').first();
      await modelButton.click();
      await models.getByLabel('配置',{exact:true}).selectOption('ccswitch_b');
      await modelButton.click();
      const draft=page.locator('.chat-composer textarea:visible');
      const input=label+'从真实控件发送';
      await draft.fill(input);
      allow=Promise.withResolvers();
      const entered=Promise.withResolvers();
      const client=await f.providers.getClient({modelProviderId:'ccswitch_b'});
      const request=client.request.bind(client);
      client.request=async(method,params)=>{
        if(method==='turn/start') { client.request=request; entered.resolve(); await allow.promise; }
        return request(method,params);
      };
      f.controls.failStart=Error('fixture rejected before native acceptance');
      await draft.press('Enter');
      const continueButton=page.getByRole('button',{name:'继续当前会话',exact:true});
      if(!isEmployee)await continueButton.click();
      await page.getByText(/正在切换至/).waitFor();
      await entered.promise;
      if(isEmployee)assert.equal(await continueButton.count(),0);
      const second=await page.context().newPage();
      try {
        await second.goto(origin+'/?'+params);
        await second.locator('article').getByText(input,{exact:true}).waitFor();
        assert.equal(await second.locator('article').getByText(input,{exact:true}).count(),1);
        const confirmation=second.getByRole('button',{name:'重新确认指令'});
        await confirmation.click();
        assert.equal(submissions.length,1,'a second page must check pending status without posting again');
      } finally { await second.close(); }
      allow.resolve();
      await page.getByText('模型切换失败',{exact:true}).waitFor();
      f.controls.failStart=null;
      await page.reload();
      await page.locator('article').getByText(input,{exact:true}).waitFor();
      assert.match(await modelButton.innerText(),/fixture-a/i);
      await draft.fill(label+'失败后的下一条');
      const acknowledged=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/session/message' && r.request().method()==='POST');
      await draft.press('Enter');
      assert.equal((await acknowledged).status(),202);
      const previous=f.controls.starts.at(-1);
      assert.equal(previous.model,'fixture-a');
      assert.equal(previous.provider,'current');
      assert.equal(submissions.at(-1).modelSettings,undefined);
      await f.clients.get('current').finish(previous.threadId);
      await page.reload();
      await page.locator('article').getByText('隔离夹具回复',{exact:true}).last().waitFor();
      await page.getByRole('button',{name:'重新确认指令'}).last().click();
      await page.getByText(/已切换至 fixture-b/).last().waitFor();
      assert.equal(submissions.length,3);
      assert.equal(submissions[0].submissionId,submissions[2].submissionId);
      assert.equal(submissions[2].retryUnaccepted,true);
      assert.equal(modelPosts.length,0);
      assert.deepEqual(submissions[0].modelSettings,{model:'ccswitch_b::fixture-b',reasoningEffort:'high',...(!isEmployee&&{continueCurrent:true})});
      assert.deepEqual(submissions[2].modelSettings,submissions[0].modelSettings);
      assert.equal(submissions[2].threadId,id);
      const run=f.controls.starts.at(-1);
      assert.notEqual(run.threadId,id);
      await f.clients.get('ccswitch_b').finish(run.threadId);
      const switchedResult = await f.call('message_list',{project:isEmployee?worker.projectKey:'ordinary',thread:id});
      const switchedMessages = switchedResult.messages;
      const switchedRows = switchedMessages.filter(message => message.submissionId === submissions.at(-1)?.submissionId);
      assert.equal(switchedRows.length,1);
      assert.ok(switchedResult.systemNotices.includes('已切换至 fixture-b'),JSON.stringify({notices:switchedResult.systemNotices,switchedRows}));
      await page.reload();
      await page.locator('article').getByText('隔离夹具回复',{exact:true}).last().waitFor();
      await page.locator('article').getByText(label+'原中途回复',{exact:true}).waitFor();
      await page.locator('article').getByText(/原引用内容/).first().waitFor();
      const visibleCopies = await page.locator('article').getByText(input,{exact:true}).evaluateAll(nodes=>nodes.map(node=>node.closest('[data-message-id]')?.dataset.messageId));
      const visibleHistory = await f.api('/api/session?'+new URLSearchParams({threadId:id,...(isEmployee&&{conversationId:employee.conversationId})}));
      const nativeRows = visibleHistory.body.messages.filter(row=>row.role==='user' && row.text===input);
      assert.equal(visibleCopies.length,1,JSON.stringify({visibleCopies, rows:nativeRows.map(row=>[row.id,row.submissionId,row.deliveryState])}));
      assert.equal(nativeRows.length,1);
      assert.equal(nativeRows[0].submissionId,submissions[0].submissionId);
      assert.equal(new URL(page.url()).searchParams.get('thread'),id);
      console.log(label+'：真实控件切换、拒收重试、刷新原窗口均通过');
    }finally{
      allow?.resolve();
      await context.close();
    }
  }
});
