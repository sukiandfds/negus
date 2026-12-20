import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createLatencyService } from '../../windows/server/ops-latency/service.mjs';
import { correlateLatency } from '../../windows/server/ops-latency/correlation.mjs';
import { latencyRoutes } from '../../windows/server/ops-latency/routes.mjs';
import { latencyRuntimeEvents } from '../../windows/server/ops-latency/runtime-events.mjs';
import { createRealtimeHub } from '../../windows/server/http/realtime-hub.mjs';
import { createExecutionTracker } from '../../windows/server/execution/execution-tracker.mjs';
import { createConversationMessageRoutes } from '../../windows/server/conversations/routes/conversation-message-routes.mjs';
import { createConversationInteractionRoutes } from '../../windows/server/conversations/routes/conversation-interaction-routes.mjs';
import { createFollowUpQueueService } from '../../windows/server/follow-up-queue/follow-up-queue-service.mjs';
import { createFollowUpQueueRoutes } from '../../windows/server/follow-up-queue/routes.mjs';
import { publicUserInputRequest, steerTurn } from '../../windows/server/execution/protocol.mjs';
import { createSubmissionStore } from '../../windows/server/conversations/submission-store.mjs';
import { externalRoutes } from '../../windows/server/external-assistant/routes.mjs';
import { externalAccess } from '../../windows/server/external-assistant/access.mjs';
import { authorized } from '../../windows/server/http/access-control.mjs';
import { sendJson } from '../../windows/server/http/request-utils.mjs';

test('employee composer, proactive alert, visible reply and granted MCP read the same record', {timeout:40_000}, async () => {
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-browser-'));
  const token = randomUUID();
  const employee = { id:'fixture-ops',name:'运营验证员工', mainThreadId:'fixture-thread' };
  const thread = employee.mainThreadId, conversationId = 'fixture-conversation';
  const binding = { agentId:employee.id, conversationId, runtimeSessionId:thread };
  const summary = { threadId:thread,title:'运营验证主对话',name:employee.name,cwd:root,source:'codex',messageCount:2,
    latestMessageAt:new Date().toISOString(),updatedAt:new Date().toISOString() };
  const row = { ...summary, id:thread, role:'main',main:true,agentId:employee.id,conversationId };
  const project = { id:'ops-test',projectId:'ops-test',kind:'employee',employeeId:employee.id,name:employee.name,mainThreadId:thread,
    mainConversationId:conversationId,conversations:[row] };
  const directory = { list:async()=>({ projects:[project,{projectId:'ops-history',kind:'personal',root,conversations:[]},{projectId:'outside',conversations:[{threadId:'outside-thread'}]}] }) };
  const registry = { list:()=>[employee] };
  const messages = [{id:'seed',role:'assistant',text:'原对话已打开',createdAt:'2026-10-01T00:00:00Z'}];
  const ledger = correlateLatency(createLatencyService({ root, onIncidentChange:()=>hub.broadcast({type:'feature_changed',feature:'assistant_latency_list'}) }));
  const hub = createRealtimeHub({ latency:ledger });
  const streams = new Set();
  let blockStream = false;
  const execution = createExecutionTracker({ broadcast:hub.broadcast, onTurnTerminal:event=>queue.handleTurnTerminal(event),
    observeLatency:latencyRuntimeEvents(ledger,()=>({employee:employee.id,conversation:conversationId})) });
  let latest, input, rejectNext = false, steerMode = '';
  const protocol = (method,p={},id) => execution.handleProtocolMessage({method,id,params:{threadId:thread,turnId:latest?.turn,...p}});
  const runtime = {
    async sendMessage({requestId}) {
      if (steerMode) {
        const mode = steerMode;
        steerMode = '';
        return steerTurn({request(_method,_params,{onNativeRejected}) {
          if (mode === 'uncertain') throw Error('fixture transport disconnected');
          onNativeRejected();
          throw Object.assign(Error('fixture explicitly refused'),{nativeRejectedMethod:'turn/steer',statusCode:422});
        }},{threadId:thread,clientUserMessageId:requestId},latest.turn,{latency:ledger});
      }
      if (rejectNext) {
        rejectNext = false;
        throw Object.assign(new Error('隔离验收：原生提交未被接收'),{statusCode:422});
      }
      const turn='turn-'+randomUUID();
      latest={turn,requestId};
      ledger.markOperation(thread,requestId,'dispatch');
      protocol('turn/started',{turn:{id:turn}});
      protocol('item/started',{item:{id:'user-'+turn,type:'userMessage',clientUserMessageId:requestId}});
      return { threadId:thread,turnId:turn };
    },
    getPendingUserInput: () => input,
    readSession: async () => ({threadId:thread,messages}),
    respondToUserInput: () => { input = undefined; },
  };
  let followUnread = false;
  const media = {resolveMany:()=>[]};
  const queue = createFollowUpQueueService({ stateFile:path.join(root,'fixture-queue.json'),latency:ledger, execution,media,
    identifyLatencyThread:()=>({employee:employee.id,conversation:conversationId}),
    conversations:{sendMessage:(thread,text,attachments,requestId)=>runtime.sendMessage({requestId}),updateModel:async()=>{},updateReasoningEffort:async()=>{}},
    publishThreadEvent:execution.publishThreadEvent });
  const queueRoutes = createFollowUpQueueRoutes({queue,media});
  const route = createConversationMessageRoutes({ latency:ledger, employeeRuntime:runtime, execution, media:{resolveMany:()=>[]}, publicAttachment:file=>file,
    authorizeAgentThread:async()=>binding, isEmployeeDirectBinding:()=>true, submissionStore:createSubmissionStore(),
    publishThreadEvent:execution.publishThreadEvent, followUpQueue:queue });
  const interact = createConversationInteractionRoutes({ execution, latency:ledger, authorizeAgentThread:async()=>binding,
    sessionSource:()=>runtime, publicUserInputRequest,
    publishThreadEvent:execution.publishThreadEvent });
  const ops = latencyRoutes(ledger,registry);
  const external = externalRoutes({ projectRoot:root, directory, execution, latency:ledger, latencyRegistry:registry,
    conversations:{ listSessions:async()=>[{threadId:'archived-in-scope',cwd:root},{threadId:'archived-outside',cwd:root+'/unrelated'}] } });
  ledger.begin({thread:'archived-in-scope',submission:'fixture-archive',origin:'diagnostic'});
  ledger.begin({thread:'archived-outside',submission:'fixture-outside',origin:'diagnostic'});
  const access = externalAccess(root);
  const { secret } = await access.issue(0,'audit-ops');
  const vite = await createServer({root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,
    cacheDir:path.join(root,'vite-cache'),
    optimizeDeps:{include:['react','react-dom','react/jsx-runtime','react/jsx-dev-runtime']},
    esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:JSON.stringify('ops-fixture'),__PLUGINS__:'[]'},
    resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:0},
    plugins:[{name:'ops-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
      const url = new URL(req.url,'http://localhost');
      try {
        if (url.pathname === '/mcp/muse') return await external.mcp(req,res,url);
        if (!url.pathname.startsWith('/api/') && url.pathname !== '/events') return next();
        if (!authorized(req,token)) return sendJson(res,{},401);
        if (url.pathname === '/events') {
          if (blockStream) { res.writeHead(503); res.end(); return; }
          streams.add(res); res.on('close',()=>streams.delete(res));
          return hub.connect(req,res);
        }
        if (await ops(req,res,url) || await route(req,res,url) || await interact(req,res,url) || await queueRoutes(req,res,url)) return;
        const payload = {
          '/api/project':{name:'隔离验收',root,mode:'interactive'},
          '/api/project-directory':{projects:[project]}, '/api/sessions':[summary], '/api/group/rooms':{rooms:[]},
          '/api/dot/briefing':{unreadCount:Number(followUnread),updates:followUnread?[{id:'followed-fixture',revision:'revision-1',label:'关注更新'}]:[],sections:[],assistant:null},
          '/api/dot/ongoing':{items:[],projects:[]},
          '/api/desktop/workspace':{revision:0,value:url.searchParams.get('key')==='origins'?['user','employee','assistant']:[]},
          '/api/model-defaults':{providerId:'current',model:'fixture',effort:'high',archivedProviderIds:[]},
          '/api/models':[{id:'fixture',model:'fixture',displayName:'fixture',isDefault:true,defaultReasoningEffort:'high',modelProviderId:'current',supportedReasoningEfforts:[{reasoningEffort:'high',description:'High'}]}],
        };
        if (url.pathname==='/api/session') {
          const session = execution.completeSession({...summary,messages,model:'fixture',reasoningEffort:'high',modelProviderId:'current'},true);
          return sendJson(res,{...session,session,status:execution.getStatus(thread),queue:[],context:{phase:'idle',threadId:thread,model:'fixture',reasoningEffort:'high',modelProviderId:'current'}});
        }
        sendJson(res,payload[url.pathname]||{});
      } catch (e) { if (!res.headersSent) sendJson(res,{error:e.message},e.statusCode || 500); else res.end(); }
    });}}]});
  let browser, client;
  try {
    await vite.listen();
    const base = 'http://127.0.0.1:'+vite.httpServer.address().port;
    const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
    browser = await chromium.launch({channel:'chrome'});
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => console.error('Chrome:',error.message));
    await page.goto(base+'/?'+new URLSearchParams({token,thread,agent:employee.id,conversationId}));
    await page.locator('article').getByText('原对话已打开',{exact:true}).waitFor();
    const composer = page.locator('.chat-composer textarea:visible');
    const start = async text => {
      await composer.fill(text);
      const received = page.waitForResponse(r=>r.url().includes('/api/session/message')&&r.request().method()==='POST');
      await composer.press('Enter');
      const response = await received;
      const payload = await response.json();
      assert.equal(response.status(),202,JSON.stringify(payload));
      return payload;
    };
    const read = async (params = {}) => {
      const r = await fetch(base+'/api/ops/latency?'+new URLSearchParams({token,thread,...params}));
      assert.equal(r.status,200);
      return r.json();
    };
    const wait = async predicate => {
      for (let i=0;i<32;i++) { const result = await predicate(); if (result) return result; await new Promise(r=>setTimeout(r,125)); }
      throw Error('等待持久记录超时');
    };
    const complete = (text, turn = latest.turn) => {
      protocol('item/agentMessage/delta',{delta:text,itemId:'reply-'+turn});
      protocol('item/completed',{item:{id:'reply-'+turn,type:'agentMessage',phase:'final_answer',text}});
      protocol('turn/completed',{turn:{id:turn,status:'completed'}});
    };
    const normal = await start('正常轮次');
    await page.getByRole('button',{name:'等候队列',exact:true}).click();
    await composer.fill('从原控件排队');
    const queuedPost = page.waitForResponse(r=>r.url().includes('/api/session/queue')&&r.request().method()==='POST');
    await composer.press('Enter');
    const queuedResponse = await queuedPost;
    const queuePayload = await queuedResponse.json();
    const queued = queuePayload.item;
    assert.ok(queued?.submissionId,JSON.stringify({payload:queuePayload,request:queuedResponse.request().postDataJSON()}));
    const queuedRecord = await wait(async()=> (await read({submission:queued.submissionId})).records.find(r=>r.events.some(e=>e.stage==='queue_ack')));
    assert.notEqual(queuedRecord.spans.queueReceiptMs,null);
    complete('第一轮真实页面回复');
    await page.getByLabel('真实项目对话').getByText('第一轮真实页面回复',{exact:true}).waitFor();
    const normalRead = await wait(async()=> (await read({submission:normal.submissionId})).records.find(r=>r.pageState==='rendered'));
    assert.ok(normalRead.spans.sendToVisibleMs < 10_000);
    assert.ok(normalRead.events.some(e=>e.stage==='client_received'));
    assert.notEqual(normalRead.spans.internalTextToPushMs,null);
    await wait(async()=>latest.turn!==normal.turnId);
    complete('排队正文已显示');
    await page.getByLabel('真实项目对话').getByText('排队正文已显示',{exact:true}).waitFor();
    await wait(async()=> (await read({submission:queued.submissionId})).records.find(r=>r.pageState==='rendered'));
    await composer.waitFor();
    const slow = await start('等待追问和重连');
    protocol('item/started',{item:{id:'tool-fixture',type:'mcpToolCall'}});
    await new Promise(r=>setTimeout(r,20));
    protocol('item/completed',{item:{id:'tool-fixture',type:'mcpToolCall'}});
    await new Promise(r=>setTimeout(r,20));
    protocol('item/started',{item:{id:'next-fixture',type:'reasoning'}});
    protocol('mcpServer/elicitation/request',{latencyAutomaticResponse:true},'auto-elicitation');
    input = {id:'request-1',method:'item/tool/requestUserInput',params:{threadId:thread,turnId:slow.turnId,questions:[{id:'choice',question:'真实追问正文'}]}};
    protocol('item/tool/requestUserInput',input.params,input.id);
    protocol('item/tool/requestUserInput',input.params,input.id);
    await page.getByRole('button',{name:/Dot · 1 条运营提醒/}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Dot',exact:true}).count(),0);
    const checkComposerClear = async () => {
      const bounds = await page.locator('.dot-quick-alert').boundingBox();
      const inputBox = await composer.boundingBox();
      assert.ok(bounds && inputBox && bounds.y + bounds.height < inputBox.y, 'Dot must stay above the composer and send action');
    };
    await checkComposerClear();
    followUnread=true;
    await page.setViewportSize({width:390,height:844});
    hub.broadcast({type:'feature_changed',feature:'dot_follow'});
    await page.locator('.dot-quick-alert').getByRole('button',{name:/1 条关注更新/}).waitFor();
    await page.locator('.dot-quick-alert').getByRole('button',{name:/1 条运营提醒/}).waitFor();
    await checkComposerClear();
    await page.setViewportSize({width:1280,height:900});
    const responded = await fetch(base+'/api/session/user-input?token='+token,{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({threadId:thread,requestId:input.id,answers:{choice:{answers:['回答']}}})});
    assert.equal(responded.status,200,await responded.text());
    await page.getByRole('button',{name:/Dot · 1 条运营提醒/}).waitFor({state:'hidden'});
    const alert = page.getByRole('button',{name:/Dot · 1 条运营提醒/});
    await alert.waitFor({timeout:12_000}).catch(async error=>{
      console.error('visible buttons:',await page.locator('.dot-quick-alert').innerText().catch(()=>''));
      console.error('latency state:',JSON.stringify({alerts:(await read({alerts:'1',open:'1'})).alerts}));
      throw error;
    });
    const open = (await read({submission:slow.submissionId})).alerts.find(a=>a.kind==='first_visible_timeout');
    assert.equal(open.state,'open');
    await alert.click();
    await page.getByText(/10 秒内未收到正文呈现回执 · 待核查/).waitFor().catch(async error => {
      console.error('Dot ledger:',await page.locator('.dot-latency').count(),await page.locator('body').innerText());
      throw error;
    });
    await page.locator('.dot-latency-record').filter({hasText:employee.id}).first().locator('summary').click();
    await page.getByRole('table',{name:'工具执行与下一步间隔'}).waitFor();
    await page.getByText('本轮包含系统自动应答。',{exact:true}).waitFor();
    await page.getByLabel('功能导航').getByRole('button',{name:'消息',exact:true}).click();
    blockStream=true;
    for (const stream of streams) stream.destroy();
    await wait(async()=> (await read({submission:slow.submissionId})).records[0].pageState==='disconnected');
    complete('断线后重新看到正文');
    await page.close();
    blockStream=false;
    const reopened = await browser.newPage({viewport:{width:1280,height:900}});
    await reopened.goto(base+'/?'+new URLSearchParams({token,thread,agent:employee.id,conversationId}));
    await reopened.getByLabel('真实项目对话').getByText('断线后重新看到正文',{exact:true}).waitFor({timeout:9000});
    const recovered = await wait(async()=> {
      const result = await read({submission:slow.submissionId});
      return result.alerts.some(a=>a.id===open.id&&a.state==='recovered') && result;
    });
    assert.equal(recovered.alerts.filter(a=>a.kind==='question').length,1);
    assert.ok(recovered.records[0].events.some(e=>e.stage==='automatic_input_response'&&e.id==='auto-elicitation'));
    assert.equal(recovered.records[0].tools[0].id,'tool-fixture');
    assert.equal(recovered.records[0].spans.sendToVisibleMs,null);
    assert.doesNotMatch(JSON.stringify(recovered),/真实追问正文|等待追问和重连|断线后重新看到正文/);

    client = new Client({name:'ops-acceptance',version:'1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp/muse'),{
      requestInit:{headers:{authorization:'Bearer '+secret}},
    }));
    const call = async (args) => client.callTool({name:'system_view',arguments:{action:'assistant_latency_list',...args}});
    const result = await call({thread,submission:slow.submissionId});
    assert.equal(result.isError,undefined,JSON.stringify(result));
    const mcp = JSON.parse(result.content[0].text);
    assert.deepEqual(mcp.records,recovered.records);
    assert.deepEqual(mcp.alerts,recovered.alerts);
    assert.equal((await call({thread:'outside-thread'})).isError,true);
    const archived = await call({thread:'archived-in-scope'});
    assert.equal(JSON.parse(archived.content[0].text).records[0].thread,'archived-in-scope');
    assert.equal((await call({thread:'archived-outside'})).isError,true);
    rejectNext = true;
    const post = () => reopened.waitForResponse(r=>r.url().includes('/api/session/message')&&r.request().method()==='POST');
    const failedPost = post();
    const newComposer = reopened.locator('.chat-composer textarea:visible');
    await newComposer.fill('验证原指令重试');
    await newComposer.press('Enter');
    const failed = await failedPost;
    assert.equal(failed.status(),422);
    const submission = failed.request().postDataJSON().submissionId;
    const failure = await wait(async()=> (await read({submission})).alerts.find(a=>a.kind==='execution_exception'&&a.state==='open'));
    const retryPost = post();
    await reopened.getByRole('button',{name:'重新确认指令'}).click();
    const retried = await retryPost;
    assert.equal(retried.status(),202);
    assert.equal(retried.request().postDataJSON().submissionId,submission);
    complete('重试后正文已显示');
    await reopened.getByLabel('真实项目对话').getByText('重试后正文已显示',{exact:true}).waitFor();
    const retry = await wait(async()=>{
      const snapshot = await read({submission});
      return snapshot.records.some(r=>r.pageState==='rendered') && snapshot;
    });
    assert.equal(retry.records.length,2);
    assert.deepEqual(retry.alerts.filter(a=>a.kind==='execution_exception').map(a=>[a.id,a.state]),[[failure.id,'recovered']]);
    const submitOnReopen = async text => {
      const response = post();
      await newComposer.fill(text);
      await newComposer.press('Enter');
      return response;
    };
    const originalResponse = await submitOnReopen('验证同轮追加的原指令');
    assert.equal(originalResponse.status(),202);
    const original = await originalResponse.json();
    steerMode = 'reject';
    assert.equal((await submitOnReopen('验证明确拒绝')).status(),422);
    protocol('item/completed',{item:{id:'original-comment',type:'agentMessage',phase:'commentary',text:'明确拒绝后仍属于原指令'}});
    await reopened.getByLabel('真实项目对话').getByText('明确拒绝后仍属于原指令',{exact:true}).waitFor();
    const originalRecord = await wait(async()=> (await read({submission:original.submissionId})).records.find(r=>r.pageState==='rendered'));
    assert.ok(originalRecord.events.some(e=>e.stage==='body_pushed'&&e.id==='original-comment'));
    steerMode='uncertain';
    const uncertainResponse = await submitOnReopen('验证结果不明');
    assert.equal(uncertainResponse.status(),202);
    const uncertain = await uncertainResponse.json();
    assert.equal(uncertain.status,'pending');
    await wait(async()=> (await read({submission:uncertain.submissionId})).records[0]?.unknown.includes('steer_acceptance'));
    const verifySubmission = async () => (await fetch(base+'/api/session/submission?'+new URLSearchParams({
      token,threadId:thread,submissionId:uncertain.submissionId,conversationId,
    }))).json();
    assert.equal((await verifySubmission()).status,'pending');
    protocol('item/started',{item:{id:'verified-late',type:'userMessage',clientUserMessageId:uncertain.submissionId}});
    assert.equal((await verifySubmission()).status,'accepted');
    await reopened.getByLabel('功能导航').getByRole('button',{name:'Dot',exact:true}).click();
    await wait(async()=> (await read({submission:uncertain.submissionId})).records[0]?.pageState==='client_left');
    await new Promise(resolve=>setTimeout(resolve,10_500));
    const away = await read({submission:uncertain.submissionId});
    assert.equal(away.alerts.some(a=>a.kind==='first_visible_timeout'),false);
    const awayMcp = JSON.parse((await call({thread,submission:uncertain.submissionId})).content[0].text);
    assert.deepEqual(awayMcp.records,away.records);
    assert.deepEqual(awayMcp.alerts,away.alerts);
    complete('核对原编号后的正文');
    await reopened.getByLabel('功能导航').getByRole('button',{name:'消息',exact:true}).click();
    await reopened.getByLabel('真实项目对话').getByText('核对原编号后的正文',{exact:true}).waitFor();
    console.log(JSON.stringify({normalMs:normalRead.spans, queueReceiptMs:queuedRecord.spans.queueReceiptMs,
      tools:recovered.records[0].tools, slowMs:recovered.records[0].spans,
      timeout:open.id,recovered:mcp.alerts.find(a=>a.id===open.id).state, outsideGrant:'denied'}));
  } finally {
    await client?.close(); await browser?.close(); hub.close(); await queue.close(); await vite.close(); await execution.close();
    await ledger.close(); rmSync(root,{recursive:true,force:true});
  }
});
