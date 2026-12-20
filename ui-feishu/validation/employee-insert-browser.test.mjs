import { codexMessageId } from '../../windows/server/conversations/message-identity.mjs';
import { appendFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { modelWorkflow } from '../../windows/tests/model-workflow.fixture.mjs';

test('Chrome: employee main conversation keeps live execution below successive inserts', { timeout: 60000 }, async t => {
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

  for(const [index,width] of [1280,390].entries()){
    const worker=f.workers[index], employee=f.registry.require(worker.id);
    const context=await browser.newContext({viewport:{width,height:844}});
    const page=await context.newPage();
    const gate=Promise.withResolvers();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      const id=employee.mainThreadId;
      const label='员工';
      const title=label+'隔离窗口';
      const summary={threadId:id,title,cwd:f.root,source:'codex',model:'fixture-a',messageCount:4,updatedAt:'2026-11-29T00:00:00.000Z'};
      const params=new URLSearchParams({thread:id,agent:worker.id,conversation:employee.conversationId});
      const submissions=[];

      await page.context().addInitScript(()=>{const sources=new Set();
        window.EventSource=class { readyState=1; constructor(){sources.add(this);setTimeout(()=>this.onopen?.(),0);} close(){sources.delete(this);} };
        window.emit=event=>sources.forEach(source=>source.onmessage?.({data:JSON.stringify(event)}));});
      await page.context().route('**/api/**',async route=>{
        const request=route.request(), url=new URL(request.url());
        if(!url.pathname.startsWith('/api/'))return route.continue();
        const reply=(json,status=200)=>route.fulfill({json,status});
        if(url.pathname==='/api/project')return reply({name:'隔离项目',root:f.root,mode:'interactive'});
        if(url.pathname==='/api/project-directory')return reply({projects:[{id:worker.projectKey,kind:'employee',
          employeeId:worker.id,name:worker.name,root:f.root,mainThreadId:id,mainConversationId:employee.conversationId,
          conversations:[{id,threadId:id,main:true,role:'main',conversationId:employee.conversationId,title}]}]});
        if(url.pathname==='/api/employee/session')return reply({threadId:id,conversationId:employee.conversationId});
        if(url.pathname==='/api/sessions')return reply([summary]);
        if(url.pathname==='/api/models')return reply([
          {model:'fixture-a',displayName:'fixture-a',modelProviderId:'current',providerDisplayName:'A',supportedReasoningEfforts:[{reasoningEffort:'high',description:'high'}],defaultReasoningEffort:'high'},
          {model:'ccswitch_b::fixture-b',displayName:'fixture-b',modelProviderId:'ccswitch_b',providerDisplayName:'B',supportedReasoningEfforts:[{reasoningEffort:'high',description:'high'}],defaultReasoningEffort:'high'},
        ]);
        if(url.pathname==='/api/session/provider-copy')return reply({error:'unexpected copy'},409);

        if(url.pathname==='/api/session/message' && request.method()==='POST'){
          submissions.push(request.postDataJSON());
          if(submissions.length===2)await gate.promise;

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
      const draft=page.locator('.chat-composer textarea:visible');
      const send=async text=>{
        await draft.fill(text);
        if(width<500)await page.getByRole('button',{name:'插入发送',exact:true}).click();
        else await draft.press('Enter');
      };
      const bubble=text=>page.locator('article').filter({has:page.getByText(text,{exact:true})});
      const card=page.locator('section[aria-label="Codex 工作过程"]');
      const after=async text=>{
        await bubble(text).waitFor();
        await card.waitFor();
        assert.equal(await card.count(),1);
        assert.ok((await card.boundingBox()).y>(await bubble(text).boundingBox()).y,`card follows ${text}`);
      };
      const start=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/session/message');
      await draft.fill('开始检查');
      await draft.press('Enter');
      assert.equal((await start).status(),202);
      const run=f.controls.starts.at(-1);
      const client=f.clients.get('current');
      const native=run.threadId, turnId=f.controls.active.get(native);
      const {thread}=await client.request('thread/read',{threadId:native});
      const event=payload=>appendFile(thread.path,JSON.stringify({timestamp:new Date().toISOString(),type:'event_msg',payload:{...payload,turn_id:turnId}})+'\n');
      const original=client.request.bind(client);
      client.request=async(method,p)=>{
        if(method!=='turn/steer')return original(method,p);
        assert.equal(p.expectedTurnId,turnId);
        if(p.input[0].text==='失败检查')throw Object.assign(Error('追加被拒绝'),{nativeRejectedMethod:method,statusCode:400});
        await event({type:'user_message',message:p.input[0].text,client_user_message_id:p.clientUserMessageId});
        return {turnId};
      };
      const refresh=async()=>{await page.reload();await bubble('开始检查').waitFor();await card.waitFor();};
      await refresh();
      await send('第一条追加');
      await after('第一条追加');
      const spinner=bubble('第一条追加').getByLabel('发送中');
      assert.equal(await spinner.evaluate(node=>getComputedStyle(node).opacity),'1');
      await draft.fill('第二条追加');
      const insert=page.getByRole('button',{name:'插入发送',exact:true});
      assert.equal(await insert.isDisabled(),true);
      gate.resolve();
      await bubble('第一条追加').getByLabel('已受理').waitFor();
      await insert.click();
      await bubble('第二条追加').getByLabel('已受理').waitFor();
      const progress={id:'progress',type:'agentMessage',phase:'commentary',text:'正在检查'};
      thread.turns.at(-1).items.push(progress);
      await event({type:'agent_message',id:progress.id,message:progress.text,phase:progress.phase});
      const emit=message=>page.evaluate(event=>window.emit(event),{type:'assistant_message_completed',threadId:id,message});
      await emit({id:codexMessageId(turnId,progress.id),itemId:progress.id,turnId,role:'assistant',phase:progress.phase,text:progress.text,createdAt:new Date().toISOString()});
      await bubble('正在检查').waitFor();
      for(const text of ['第三条追加','第四条追加']){
        await send(text);
        await after(text);
        await bubble(text).getByLabel('已受理').waitFor();
      }
      await after('第四条追加');
      assert.equal(await draft.inputValue(),'');
      assert.equal(await card.evaluate(node=>node.getBoundingClientRect().bottom <= window.innerHeight),true);
      assert.equal(await bubble('正在检查').count(),1);
      await send('失败检查');
      await page.getByText(/追加被拒绝/).first().waitFor();
      assert.equal(await draft.inputValue(),'失败检查');
      assert.equal(await bubble('失败检查').getByLabel('已受理').count(),0);
      await client.finish(native,undefined,'隔离夹具回复');
      client.request=original;
      const result=await f.call('message_list',{project:worker.projectKey,thread:id});
      assert.equal(result.isError,false);
      const final=result.messages.find(row=>row.text==='隔离夹具回复');
      assert.ok(final);
      await emit({...final,phase:'final_answer'});
      await bubble('隔离夹具回复').waitFor();
      const expected=['开始检查','第一条追加','第二条追加','正在检查','第三条追加','第四条追加','隔离夹具回复'];
      const checkOrder=async()=>{
        const rows=await page.locator('article').evaluateAll(list=>list.map(row=>row.innerText));
        assert.deepEqual(rows.flatMap(row=>expected.filter(text=>row.includes(text))),expected);
      };
      await checkOrder();
      await page.reload();
      await bubble('隔离夹具回复').waitFor();
      await checkOrder();
      assert.deepEqual(errors,[]);
      const history=await f.api('/api/session?'+new URLSearchParams({threadId:id,conversationId:employee.conversationId}));
      const accepted=history.body.messages.filter(row=>submissions.slice(0,5).some(s=>s.submissionId===row.submissionId));
      assert.deepEqual(accepted.map(row=>row.text),submissions.slice(0,5).map(s=>s.text));
      assert.deepEqual(result.messages.filter(row=>expected.includes(row.text)).map(row=>row.text),expected);
      assert.equal(submissions.length,6);
      assert.deepEqual([...new Set(accepted.map(row=>row.protocolTurnId||row.turnId))],[turnId]);
      console.log(width,turnId,'same-turn messages',accepted.length,expected);
    }catch(error){console.log((await page.locator('body').innerText()).slice(-850));throw error;}
    finally{gate.resolve();await context.close();}
  }
});
