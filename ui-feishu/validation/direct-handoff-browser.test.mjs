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
    esbuild:{jsx:'automatic'}, define:{__APP_BUILD_ID__:JSON.stringify('fixture-direct-handoff')},
    resolve:{dedupe:['react','react-dom']}, server:{host:'127.0.0.1',port:0,strictPort:false}});
  t.after(()=>vite.close());
  await vite.listen();
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  t.after(()=>browser.close());
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  const worker=f.workers[0], employee=f.registry.require(worker.id);
  for(const isEmployee of [false,true]){
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>console.log('browser error',error.message));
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
      let reject, allow;
      await page.addInitScript(()=>{window.EventSource=class { readyState=1; constructor(){setTimeout(()=>this.onopen?.(),0);} close(){} };});
      await page.route('**/api/**',async route=>{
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
          {model:'fixture-a',displayName:'fixture-a',modelProviderId:'current',providerDisplayName:'A',supportedReasoningEfforts:['high'],defaultReasoningEffort:'high'},
          {model:'ccswitch_b::fixture-b',displayName:'fixture-b',modelProviderId:'ccswitch_b',providerDisplayName:'B',supportedReasoningEfforts:['high'],defaultReasoningEffort:'high'},
        ]);
        if(url.pathname==='/api/session/provider-copy')return reply({error:'unexpected copy'},409);
        if(url.pathname==='/api/session/message' && request.method()==='POST'){
          submissions.push(request.postDataJSON());
          if(reject){await allow.promise;reject=false;}
        }
        if(/^\/api\/(session(?:\/|$)|model-(?:channels|defaults))/.test(url.pathname)){
          const result=await route.fetch({url:f.origin+url.pathname+url.search});
          return route.fulfill({response:result});
        }
        if(url.pathname==='/api/group/rooms')return reply({rooms:[]});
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
      reject=true;allow=Promise.withResolvers();
      f.controls.failStart=Error('fixture rejected before native acceptance');
      await draft.press('Enter');
      const continueButton=page.getByRole('button',{name:'继续当前会话',exact:true});
      if(!isEmployee)await continueButton.click();
      await page.getByText(/正在切换至/).waitFor();
      const switchingMessages = (await f.call('message_list',{project:isEmployee?worker.projectKey:'ordinary',thread:id})).messages;
      const switchingResult = await f.call('message_list',{project:isEmployee?worker.projectKey:'ordinary',thread:id});
      const switchingRows = switchingMessages.filter(message => message.submissionId && message.submissionId === submissions.at(-1)?.submissionId);
      assert.ok(switchingRows.length <= 1, `message_list must not duplicate the switching submission: ${JSON.stringify(switchingRows)}`);
      assert.ok(switchingResult.systemNotices.some(notice => /正在切换至/.test(notice)));
      if(isEmployee)assert.equal(await continueButton.count(),0);
      allow.resolve();
      await page.getByText('模型切换失败',{exact:true}).waitFor();
      f.controls.failStart=null;
      await page.getByRole('button',{name:'重新确认指令'}).last().click();
      await page.getByText(/已切换至/).last().waitFor();
      const switchedResult = await f.call('message_list',{project:isEmployee?worker.projectKey:'ordinary',thread:id});
      const switchedMessages = switchedResult.messages;
      const switchedRows = switchedMessages.filter(message => message.submissionId === submissions.at(-1)?.submissionId);
      assert.equal(switchedRows.length,1);
      assert.ok(switchedResult.systemNotices.some(notice => notice === '已切换至 fixture-b'));
      assert.equal(submissions.length,2);
      assert.equal(submissions[0].submissionId,submissions[1].submissionId);
      assert.equal(submissions[1].retryUnaccepted,true);
      assert.equal(submissions[1].threadId,id);
      const run=f.controls.starts.at(-1);
      assert.notEqual(run.threadId,id);
      await f.clients.get('ccswitch_b').finish(run.threadId);
      await page.reload();
      await page.locator('article').getByText('隔离夹具回复',{exact:true}).waitFor();
      await page.locator('article').getByText(label+'原中途回复',{exact:true}).waitFor();
      await page.locator('article').getByText(/原引用内容/).first().waitFor();
      assert.ok(await page.locator('article').getByText(input,{exact:true}).count() >= 1);
      assert.equal(new URL(page.url()).searchParams.get('thread'),id);
      console.log(label+'：真实控件切换、拒收重试、刷新原窗口均通过');
    }finally{await page.close();}
  }
});
