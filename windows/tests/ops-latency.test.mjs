import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLatencyLedger } from '../server/ops-latency/ledger.mjs';
import { latencyRuntimeEvents } from '../server/ops-latency/runtime-events.mjs';
import { steerTurn } from '../server/execution/protocol.mjs';

test('old open alert survives healthy traffic, late receipt and repeated query', () => {
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-'));
  let now = Date.now() - 50_000;
  let ledger = createLatencyLedger({ root, now:()=>now });
  const scope = { all:true, actor:'ops-test', source:'web', employees:[{id:'dev',name:'开发'},{id:'other',name:'开发'}] };
  const page = randomUUID(), browserAttempt = randomUUID();
  const begin = submission => ledger.begin({ thread:'thread', submission, employee:'dev', browser:{page,attempt:browserAttempt,elapsed:4} });
  const query = (args = {}) => ledger.query({ alertsOnly:true, ...args },scope);
  try {
    const slow = begin('slow');
    ledger.stage(slow,'dispatch');
    now += 9_999;
    assert.equal(query().alerts.length,0);
    now++;
    const [overdue] = query().alerts;
    assert.equal(query().alerts.length,1);
    assert.equal(overdue.kind,'first_visible_timeout');
    const start = performance.now();
    for (let i=0;i<120;i++) {
      now+=5;
      const id = begin('fast'+i);
      ledger.stage(id,'dispatch');
      ledger.stage(id,'push');
      ledger.stage(id,'terminal',{status:'completed'});
      ledger.stage(id,'rendered',{page,client:true,elapsed:35});
    }
    ledger.flush();
    assert.ok(performance.now() - start < 1000);
    assert.deepEqual(query().alerts.map(x=>x.id),[overdue.id]);
    assert.equal(query().truncated,false);
    assert.equal(ledger.query({employee:'开发'},scope).candidates.length,2);
    assert.throws(() => ledger.query({thread:'thread'},{ ...scope,all:false,threads:new Set() }),{statusCode:403});
    now+=2*86_400_000;
    assert.equal(query({openOnly:true,summary:true}).alerts[0].id,overdue.id);
    ledger.bind(slow,'turn');
    ledger.publishBody('thread','turn','body',slow,42);
    const receipt = { page,thread:'thread',turn:'turn',id:'body',eventNo:42,name:'rendered',
      attempt:slow,browserAttempt,wall:now,clock:now,elapsed:20_000 };
    ledger.receipt([{ ...receipt, eventNo:41 }]);
    assert.equal(query({openOnly:true}).alerts.length,1);
    ledger.receipt([receipt,receipt]);
    const result = ledger.query({thread:'thread',submission:'slow',from:new Date(now-3*86_400_000).toISOString()},scope);
    assert.equal(result.records[0].events.filter(e=>e.stage==='rendered').length,1);
    assert.equal(result.records[0].spans.sendToVisibleMs,20_000);
    assert.equal(result.alerts[0].id,overdue.id);
    assert.equal(result.alerts[0].state,'recovered');
    assert.equal(query({openOnly:true}).alerts.length,0);
    ledger.close();
    ledger = createLatencyLedger({root,now:()=>now});
    assert.equal(query({openOnly:true}).alerts.length,0);
  } finally { ledger.close(); rmSync(root,{recursive:true,force:true}); }
});

test('real protocol question, tool interval, retry and result delivery deduplicate by incident', () => {
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-'));
  let now = Date.now();
  const ledger = createLatencyLedger({ root, now:()=>now });
  const scope = { all:true, actor:'ops-test', source:'web', employees:[{id:'dev',name:'开发'}] };
  const read = () => ledger.query({thread:'thread',submission:'retry'},scope);
  const observe = latencyRuntimeEvents(ledger,()=>({employee:'dev'}));
  const event = (method,params,turn='t') => observe(method,params,'thread',turn,now);
  try {
    const id = ledger.begin({thread:'thread',employee:'dev',submission:'retry'});
    ledger.bind(id,'t');
    event('turn/started',{turn:{id:'t'}});
    event('item/started',{item:{type:'mcpToolCall',id:'tool-1'}});
    now+=20;
    event('item/completed',{item:{type:'mcpToolCall',id:'tool-1'}});
    now+=500;
    event('item/started',{item:{type:'reasoning',id:'next'}});
    assert.deepEqual(read().records[0].tools,[{id:'tool-1',durationMs:20,nextStepGapMs:500}]);
    event('item/tool/requestUserInput',{questions:[],latencyRequestId:'invalid'});
    event('mcpServer/elicitation/request',{latencyAutomaticResponse:true,latencyRequestId:'auto-question'});
    event('item/tool/requestUserInput',{questions:[{id:'a',question:'不得入账的正文'}],latencyRequestId:'q'});
    event('item/tool/requestUserInput',{questions:[{id:'a',question:'重复正文'}],latencyRequestId:'q'});
    assert.equal(read().alerts.filter(a=>a.kind==='question').length,1);
    assert.equal(read().records[0].events.filter(e=>e.stage==='automatic_input_response').length,1);
    assert.equal(read().alerts.find(a=>a.kind==='question').state,'open');
    ledger.turn('thread','t','question_resolved',{id:'q'});
    assert.equal(read().alerts.find(a=>a.kind==='question').state,'recovered');
    assert.doesNotMatch(JSON.stringify(read()),/不得入账|重复正文/);
    event('turn/completed',{turn:{status:'failed'}});
    const failure = read().alerts.find(a=>a.kind==='execution_exception');
    assert.equal(failure.state,'open');
    now++;
    const retry = ledger.begin({thread:'thread',employee:'dev',submission:'retry'});
    ledger.bind(retry,'t2');
    event('turn/started',{turn:{id:'t2'}},'t2');
    event('turn/completed',{turn:{status:'completed'}},'t2');
    ledger.turn('thread','t2','delivery_start');
    ledger.turn('thread','t2','delivery_failed');
    const response = read();
    assert.equal(response.records.length,2);
    assert.deepEqual(response.alerts.filter(a=>a.kind==='execution_exception').map(a=>[a.id,a.state]),[[failure.id,'recovered']]);
    const delivery = response.alerts.find(a=>a.kind==='delivery_missing');
    assert.equal(delivery.state,'open');
    ledger.turn('thread','t2','delivery_complete');
    assert.deepEqual(read().alerts.filter(a=>a.kind==='delivery_missing').map(a=>[a.id,a.state]),[[delivery.id,'recovered']]);
    event('turn/started',{latencyAutomatic:true,turn:{id:'automatic'}},'automatic');
    const diagnostic = ledger.begin({thread:'thread',employee:'dev',submission:'history-read',origin:'diagnostic'});
    ledger.stage(diagnostic,'history_error',{status:'EIO'});
    const activity = ledger.query({employee:'dev',from:new Date(now-1000).toISOString()},scope).records;
    assert.equal(activity.find(r=>r.turn==='automatic').pageConditions.execution,'automatic_response');
    assert.equal(activity.find(r=>r.id===diagnostic).pageConditions.execution,'history_read_error');
  } finally { ledger.close(); rmSync(root,{recursive:true,force:true}); }
});

test('fixed body ownership across steering, a different page and a late terminal past the display cap',async () => {
  const { correlateLatency } = await import('../server/ops-latency/correlation.mjs');
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-'));
  let now = Date.now();
  const ledger = correlateLatency(createLatencyLedger({root,now:()=>now}));
  const scope = {all:true,actor:'test',source:'web'};
  const page1 = randomUUID(), attempt1 = randomUUID(), page2 = randomUUID(), attempt2 = randomUUID(), reopened = randomUUID();
  const browser = (page,attempt) => ({page,attempt,elapsed:2});
  const read = submission => ledger.query({thread:'th',submission},scope).records[0];
  const protocol = latencyRuntimeEvents(ledger);
  const observe = (method, item, extra={}) => protocol(method,{item,...extra},'th','one',now);
  const input = id => observe('item/started',{type:'userMessage',id:'input-'+id,clientUserMessageId:id});
  const start = id => observe('item/started',{type:'agentMessage',id});
  const receipt = (page,browserAttempt,id,attempt,eventNo) => ledger.receipt([{page,browserAttempt,id,attempt,eventNo,
    thread:'th',turn:'one',name:'rendered',clock:now,wall:now,elapsed:55}]);
  try {
    const trace1 = ledger.begin({thread:'th',submission:'initial',browser:browser(page1,attempt1)});
    ledger.bind(trace1,'one');
    observe('turn/started');
    input('initial');
    start('original-body');
    now+=10;
    const trace2 = ledger.queueEnter('th','queued-source',{}, {...browser(page2,attempt2),hidden:true,connected:false},now);
    ledger.markOperation('th','queued-source','queue_ack');
    ledger.queueDispatch('th','queued-source','dispatch-id');
    ledger.bindOperation('th','dispatch-id','one');
    ledger.noteSteer('th','one','dispatch-id');
    start('during-acceptance');
    assert.equal(ledger.body('th','one','during-acceptance',1,now),undefined);
    input('dispatch-id');
    input('initial'); // replay from the original input after native steer acceptance
    start('added-body');
    assert.equal(ledger.body('th','one','original-body',2,now).attempt,trace1);
    assert.equal(ledger.body('th','one','added-body',3,now).attempt,trace2);
    receipt(page2,attempt2,'original-body',trace2,2);  // wrong attempt, ignored
    receipt(page1,attempt1,'original-body',trace1,2);
    now+=10_020;
    assert.equal(read('initial').spans.sendToVisibleMs,55);
    assert.equal(read('queued-source').pageState,'background');
    const presence = name => ledger.receipt([{page:page2,browserAttempt:attempt2,thread:'th',name,clock:now,wall:now}]);
    now++;
    presence('foreground');
    assert.equal(read('queued-source').pageState,'disconnected');
    now++;
    presence('client_left');
    assert.equal(read('queued-source').pageState,'client_left');
    assert.equal(read('queued-source').alerts.some(a=>a.kind==='first_visible_timeout'),false);
    now++;
    presence('foreground');
    presence('connected');
    now+=10_000;
    assert.equal(read('queued-source').spans.queueReceiptMs,0);
    const alert = read('queued-source').alerts.find(a=>a.kind==='first_visible_timeout');
    assert.equal(alert.state,'open');
    for (let i=0;i<300;i++) {
      now++;
      observe('item/started',{type:'mcpToolCall',id:'item-'+i});
    }
    ledger.turn('th','one','terminal',{status:'completed'});
    now+=16*60_000;
    receipt(reopened,undefined,'added-body',undefined,undefined);
    ledger.turn('th','one','delivery_expected');
    now+=10_010;
    ledger.flush();
    const pending = read('queued-source');
    assert.equal(pending.terminal,'completed');
    assert.equal(pending.truncated,true);
    assert.equal(pending.pageState,'rendered');
    assert.equal(pending.spans.sendToVisibleMs,null);
    assert.equal(pending.alerts.find(a=>a.id===alert.id).state,'recovered');
    assert.equal(pending.alerts.find(a=>a.kind==='delivery_missing').state,'open');
    ledger.turn('th','one','delivery_complete');
    assert.equal(read('queued-source').alerts.find(a=>a.kind==='delivery_missing').state,'recovered');
  } finally {ledger.close();rmSync(root,{recursive:true,force:true});}
});

test('explicit steer rejection releases the original body; uncertain steer waits for the original ID', async () => {
  const { correlateLatency } = await import('../server/ops-latency/correlation.mjs');
  const owners = new Map();
  const ledger = correlateLatency({ begin:({submission})=>submission, markOperation(){},
    publishBody(thread,turn,item,attempt){owners.set(item,attempt);}, stage(){} });
  for (const thread of ['employee','ordinary']) {
    const associate = item => ledger.associate(thread,'turn','item/started',{item});
    const input = id => associate({type:'userMessage',id:'native-'+id,clientUserMessageId:id});
    const body = id => {
      associate({id,type:'agentMessage'});
      ledger.body(thread,'turn',id);
      return owners.get(id);
    };
    for (const submission of ['original','reject','late']) ledger.begin({thread,submission});
    input('original');
    await assert.rejects(steerTurn({request(_method,_params,options) {
      options.onNativeRejected();
      // A body can arrive in the same native chunk, before the promise rejects.
      assert.equal(body('after-rejection'),'original');
      throw Object.assign(Error('rejected'),{nativeRejectedMethod:'turn/steer'});
    }},{threadId:thread,clientUserMessageId:'reject'},'turn',{latency:ledger}),/rejected/);
    await assert.rejects(steerTurn({request(){throw Error('transport closed');}},
      {threadId:thread,clientUserMessageId:'late'},'turn',{latency:ledger}),{uncertainSteer:{turnId:'turn'}});
    assert.equal(body('before-verification'),undefined);
    input('late');
    assert.equal(body('after-verification'),'late');
  }
});

test('foreground threshold pauses in background, after leaving the conversation and while disconnected', () => {
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-'));
  let now = Date.now();
  const ledger = createLatencyLedger({root,now:()=>now});
  const scope = {all:true,actor:'test',source:'web'};
  try {
    for (const [state,resume] of [['background','foreground'],['client_left','foreground'],['disconnected','connected']]) {
      const page = randomUUID(), browserAttempt = randomUUID();
      ledger.begin({thread:state,submission:state,browser:{page,attempt:browserAttempt,connected:true}});
      const receipt = name => ledger.receipt([{page,browserAttempt,thread:state,name,clock:now,wall:now}]);
      const read = () => ledger.query({thread:state},scope).records[0];
      now+=4_000;
      receipt(state);
      now+=20_000;
      assert.equal(read().pageState,state);
      assert.equal(read().alerts.length,0);
      receipt(resume);
      now+=5_999;
      assert.equal(read().alerts.length,0);
      now++;
      assert.equal(read().alerts[0].kind,'first_visible_timeout');
    }
  } finally { ledger.close(); rmSync(root,{recursive:true,force:true}); }
});

test('ordinary queued steer with a lost receipt verifies the persisted dispatch ID without resending', async () => {
  const { createAppServerConversationStore } = await import('../server/conversations/app-server-conversation-store.mjs');
  const { createFollowUpQueueService } = await import('../server/follow-up-queue/follow-up-queue-service.mjs');
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-ordinary-'));
  let accepted = false;
  const sent = [];
  const store = createAppServerConversationStore({projectRoot:root,client:{
    subscribe:()=>()=>{},close(){},async request(method,params) {
      if (method === 'thread/read') return {thread:{id:'ordinary',cwd:root,turns:[]}};
      assert.equal(method,'turn/steer');
      sent.push(params.clientUserMessageId);
      throw Error('connection lost before receipt');
    },
  }});
  const options = {stateFile:path.join(root,'queue.json'),conversations:store,media:{resolveMany:()=>[]},publishThreadEvent(){},
    execution:{getStatus:()=>({active:true,turnId:'turn'}),acceptedTurn:(_,id)=>accepted&&id===sent[0]?'turn':undefined}};
  let queue = createFollowUpQueueService(options);
  try {
    const item = await queue.enqueue({threadId:'ordinary',text:'verify',submissionId:'original-queue-id'});
    assert.equal((await queue.sendNow('ordinary',item.id)).state,'dispatching');
    assert.equal(queue.list('ordinary')[0].dispatchSubmissionId,sent[0]);
    await queue.close();
    accepted = true;
    queue = createFollowUpQueueService(options);
    await queue.start();
    assert.equal(queue.list('ordinary').length,0);
    assert.equal(sent.length,1);
  } finally { await queue.close();store.close();rmSync(root,{recursive:true,force:true}); }
});

test('SQLite worker keeps request loop responsive and bounds queued telemetry under bursts',async () => {
  const { createLatencyService } = await import('../server/ops-latency/service.mjs');
  const root = mkdtempSync(path.join(tmpdir(),'negus-ops-'));
  const worker = createLatencyService({root,capacity:512});
  const scope = {all:true,actor:'test',source:'web'};
  const percentiles = samples => {
    samples.sort((a,b)=>a-b);
    return {median:samples[Math.floor(samples.length/2)],p95:samples[Math.floor(samples.length*.95)]};
  };
  let ticks = 0;
  const timer = setInterval(()=>ticks++,1);
  try {
    await worker.query({alertsOnly:true,summary:true},scope);
    const normal = [], baseline = [];
    for (let group=0;group<10;group++) {
      for (let i=0;i<24;i++) {
        const submission = `normal-${group}-${i}`;
        let start = performance.now();
        const payload = {thread:'th',submission,employee:'dev'};
        baseline.push(performance.now()-start);
        start = performance.now();
        const trace = worker.begin(payload);
        worker.stage(trace,'terminal',{status:'completed'});
        normal.push(performance.now()-start);
      }
      await new Promise(r=>setTimeout(r,35));
    }
    const steady = await worker.query({thread:'th',submission:'normal-9-23'},scope);
    assert.equal(steady.records[0].terminal,'completed');
    assert.equal(steady.dropped,0);
    const ticksBefore = ticks;
    const burst = performance.now();
    for (let i=0;i<5_000;i++) worker.turn('th','turn','step_start',{id:'stress-'+i});
    const burstEnqueueMs = performance.now()-burst;
    let drained;
    for (let i=0;i<30;i++) {
      drained = await worker.query({alertsOnly:true,summary:true},scope);
      if (!drained.pending && drained.dropped > 0) break;
      await new Promise(r=>setTimeout(r,15));
    }
    assert.ok(drained.dropped > 0);
    assert.equal(drained.pending,false);
    assert.ok(ticks > ticksBefore);
    console.log(JSON.stringify({steady:240,baseline:percentiles(baseline),instrumented:percentiles(normal),
      burstEvents:5000,burstEnqueueMs,dropped:drained.dropped,mainLoopTicksWhileDraining:ticks-ticksBefore}));
  } finally { clearInterval(timer); await worker.close(); rmSync(root,{recursive:true,force:true}); }
});
