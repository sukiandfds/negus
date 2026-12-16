import test from 'node:test';
import assert from 'node:assert/strict';
import { modelWorkflow } from './model-workflow.fixture.mjs';

test('bundled settings apply once; stale pages, replay and rejected submissions preserve model and receipts', async t => {
  const f = await modelWorkflow(t);
  const { id, mainThreadId:threadId, conversationId, projectKey:project } = f.registry.require(f.workers[0].id);
  const post = (suffix, data) => f.api('/api/session/'+suffix, { threadId, conversationId, ...data });
  const send = (submissionId, data = {}) => post('message', { text: submissionId, submissionId, ...data });
  const final = async () => {
    const run = f.controls.starts.at(-1);
    await f.clients.get(run.provider).finish(run.threadId);
    return run;
  };
  const choice = { model:'ccswitch_b::fixture-b',reasoningEffort:'high' };
  const invalid = await f.api('/api/session/message',{ threadId, text:'intruder',modelSettings:choice });
  assert.equal(invalid.status,409);
  assert.equal(f.controls.starts.length,0);
  const malformed = await send('bad-effort',{modelSettings:{...choice,reasoningEffort:'broken'}});
  assert.equal(malformed.status,400);
  assert.equal(f.controls.starts.length,0);

  const first = await send('explicit',{modelSettings:choice});
  assert.equal(first.status,202,JSON.stringify(first.body));
  assert.equal(first.body.modelProviderId,'ccswitch_b');
  const original = await final();
  assert.equal(original.effort,'high');
  assert.equal(original.model,'fixture-b');
  const replay = await send('explicit',{modelSettings:choice});
  assert.equal(replay.body.replayed,true);
  assert.equal(replay.body.turnId,first.body.turnId);
  assert.equal((await send('explicit',{modelSettings:{...choice,reasoningEffort:'low'}})).status,409);
  assert.equal(f.controls.starts.length,1);

  assert.equal((await post('model',{model:'fixture-a',reasoningEffort:'medium'})).status,200);
  const stalePage = await send('stale-page-no-selection');
  assert.equal(stalePage.status,202);
  const updated = await final();
  assert.equal(updated.model,'fixture-a');
  assert.equal(updated.effort,'medium');

  const outside = await f.call('message_submit',{project:'outside',thread:threadId,submissionId:'outside',text:'outside',modelSettings:choice});
  assert.equal(outside.isError,true);
  assert.equal(f.controls.starts.length,2);
  const external = await f.call('message_submit',{project,thread:threadId,submissionId:'mcp-model',text:'authorized MCP',modelSettings:choice});
  assert.equal(external.status,'inProgress',JSON.stringify(external));
  assert.equal((await final()).model,'fixture-b');
  const history = await f.call('message_list',{project,thread:threadId});
  const web = await f.api('/api/session?'+new URLSearchParams({threadId,conversationId}));
  const browserReply = web.body.messages.find(row=>row.turnId===external.turnId && row.role==='assistant');
  const assistantReply = history.messages.find(row=>row.turnId===external.turnId && row.role==='assistant');
  assert.equal(assistantReply.text,'隔离夹具回复');
  assert.equal(browserReply.id,assistantReply.id);
  assert.equal(assistantReply.authorName,f.registry.require(id).name);
  assert.equal(web.body.messages.filter(row=>row.id===assistantReply.id).length,1);
});

test('ordinary send checks fresh provider selection and preserves explicit effort in first sends', async t => {
  const f = await modelWorkflow(t);
  const threadId = f.ordinaryId;
  const selection = { model:'ccswitch_b::fixture-b',reasoningEffort:'low' };
  const send = modelSettings => f.api('/api/session/message',{threadId,text:'ordinary',submissionId:'route-switch',modelSettings,retryUnaccepted:true});
  const stale = await send(selection);
  assert.equal(stale.status,409);
  assert.match(stale.body.error,/确认切换/);
  assert.equal(f.controls.starts.length,0);
  const switched = await f.api('/api/session/message',{threadId,text:'ordinary',submissionId:'confirmed-switch',modelSettings:{...selection,continueCurrent:true}});
  assert.equal(switched.status,202,JSON.stringify(switched.body));
  assert.equal(switched.body.threadId,threadId);
  const run = f.controls.starts.at(-1);
  assert.equal(run.provider,'ccswitch_b');
  assert.equal(run.effort,'low');
  await f.clients.get(run.provider).finish(run.threadId);
  const created = await f.api('/api/session',{model:'fixture-a',modelProviderId:'current',reasoningEffort:'high',projectRoot:f.root});
  assert.equal(created.status,201);
  const first = await f.api('/api/session/message',{threadId:created.body.threadId,text:'new conversation',submissionId:'first-new'});
  assert.equal(first.status,202,JSON.stringify(first.body));
  const fresh = f.controls.starts.at(-1);
  assert.equal(fresh.threadId,created.body.threadId);
  assert.equal(fresh.effort,'high');
});

for (const employee of [false, true]) {
  test(`failed B reopens at A, next send really uses A, retry uses B (${employee ? 'employee' : 'ordinary'})`, async t => {
    const f = await modelWorkflow(t);
    const profile = f.registry.require(f.workers[0].id);
    const threadId = employee ? profile.mainThreadId : f.ordinaryId;
    const binding = employee ? {conversationId: profile.conversationId} : {};
    const send = (submissionId, data = {}) => f.api('/api/session/message', {threadId,...binding,text:submissionId,submissionId,...data});
    const finish = async error => {
      const run = f.controls.starts.at(-1);
      await f.clients.get(run.provider).finish(run.threadId,error);
      return run;
    };
    const context = async () => (await f.api('/api/session/context?'+new URLSearchParams({threadId,...binding}))).body;
    const B = {model:'ccswitch_b::fixture-b',reasoningEffort:'low',...(!employee && {continueCurrent:true})};

    assert.equal((await send('success-A')).status,202);
    const A = await finish();
    assert.equal(A.model,'fixture-a');
    f.controls.failStart = Error('fixture rejection before native acceptance');
    const rejected = await send('failed-B',{modelSettings:B});
    assert.ok(rejected.status >= 400);
    assert.equal((await context()).lastSuccessfulSettings.model,'fixture-a');
    const reopened = await f.api('/api/session?'+new URLSearchParams({threadId,...binding,view:'1'}));
    assert.deepEqual(reopened.body.deliveryMessages.find(row=>row.submissionId==='failed-B').modelSettings,B);
    f.controls.failStart = null;
    assert.equal((await send('next-A')).status,202);
    assert.equal((await finish()).model,'fixture-a');

    const retry = await send('failed-B',{modelSettings:B,retryUnaccepted:true});
    assert.equal(retry.status,202,JSON.stringify(retry.body));
    const retried = await finish(Error('fixture failed after native acceptance'));
    assert.equal(retried.model,'fixture-b');
    assert.equal(retried.effort,'low');
    const replay = await send('failed-B',{modelSettings:B,retryUnaccepted:true});
    assert.equal(replay.body.turnId,retry.body.turnId);
    assert.equal(replay.body.replayed,true);
    assert.equal((await context()).lastSuccessfulSettings.model,'fixture-a');
    const history = await f.api('/api/session?'+new URLSearchParams({threadId,...binding}));
    const failed = history.body.messages.find(row=>row.submissionId==='failed-B');
    assert.equal(failed.deliveryState,'failed');
    assert.deepEqual(failed.sendModelSettings,B);
    assert.equal((await send('next-after-terminal-failure')).status,202);
    assert.equal((await finish()).model,'fixture-a');
  });
}

test('ordinary explicit queue checks the configured route at enqueue and before native dispatch', async t => {
  const f = await modelWorkflow(t);
  const threadId = f.ordinaryId, project='ordinary';
  const A={model:'fixture-a',reasoningEffort:'high'}, B={model:'ccswitch_b::fixture-b',reasoningEffort:'low'};
  const web = (modelSettings, submissionId) => f.api('/api/session/queue',{threadId,modelSettings,submissionId,text:submissionId,held:true});
  const mcp = (modelSettings, text) => f.call('queue_add',{project,thread:threadId,modelSettings,text,requestId:text,held:true});
  assert.equal((await web(B,'denied-web')).status,409);
  assert.equal((await mcp(B,'denied-mcp')).isError,true);
  assert.deepEqual(f.queue.list(threadId),[]);
  const queuedWeb = (await web(A,'queued-web')).body.item;
  const queuedMcp = await mcp(A,'queued-mcp');
  assert.ok(queuedMcp.itemId,JSON.stringify(queuedMcp));
  const listed = await f.call('queue_list',{project,thread:threadId});
  assert.deepEqual(listed.items.map(item=>item.id),[queuedWeb.id,queuedMcp.itemId]);
  const switched = await f.api('/api/session/message',{threadId,text:'switch in original',submissionId:'confirmed',
    modelSettings:{...B,continueCurrent:true}});
  assert.equal(switched.status,202,JSON.stringify(switched.body));
  const run = f.controls.starts.at(-1);
  await f.clients.get(run.provider).finish(run.threadId);
  await f.api('/api/session/queue',{threadId,action:'sendNow',itemId:queuedWeb.id});
  await f.call('queue_dispatch',{project,thread:threadId,item:queuedMcp.itemId,mode:'now',requestId:'dispatch-queued'});
  assert.equal(f.controls.starts.length,1);
  assert.equal(f.queue.list(threadId).length,2);
  assert.ok(f.queue.list(threadId).every(row=>row.state==='failed' && /退出等候队列/.test(row.error)));
});

test('pending settings survive a fresh read; resend compares the original identity and fingerprint', async t => {
  const f = await modelWorkflow(t);
  const threadId = f.ordinaryId;
  const payload={threadId,submissionId:'pending-switch',text:'hold native acceptance',
    modelSettings:{model:'ccswitch_b::fixture-b',reasoningEffort:'low',continueCurrent:true}};
  const target=f.providers.getClient({modelProviderId:'ccswitch_b'});
  const client=await target;
  const entered=Promise.withResolvers(), release=Promise.withResolvers();
  const original=client.request.bind(client);
  client.request=async(method,params)=>{
    if(method==='turn/start'){entered.resolve();await release.promise;}
    return original(method,params);
  };
  const posted=f.api('/api/session/message',payload);
  try {
    await entered.promise;
    const reload=await f.api('/api/session?'+new URLSearchParams({threadId,view:'1'}));
    const pending=reload.body.deliveryMessages.find(row=>row.submissionId===payload.submissionId);
    assert.equal(pending.state,'pending');
    assert.deepEqual(pending.modelSettings,payload.modelSettings);
    const statusQuery='/api/session/submission?'+new URLSearchParams({threadId,submissionId:payload.submissionId});
    const status=(await f.api(statusQuery)).body;
    assert.equal(status.status,'pending');
    assert.deepEqual(status.modelSettings,payload.modelSettings);
    const changed=await f.api('/api/session/message',{...payload,modelSettings:{...payload.modelSettings,reasoningEffort:'high'}});
    assert.equal(changed.status,409);
    assert.equal(f.controls.starts.length,0);
    const duplicate=f.api('/api/session/message',payload);
    release.resolve();
    const [accepted,replayed]=await Promise.all([posted,duplicate]);
    assert.equal(accepted.status,202);
    assert.equal(replayed.body.turnId,accepted.body.turnId);
    assert.equal(replayed.body.replayed,true);
    assert.equal(f.controls.starts.length,1);
    const run=f.controls.starts[0];
    await client.finish(run.threadId);
    const terminal=(await f.api(statusQuery)).body;
    assert.equal(terminal.turnId,accepted.body.turnId);
    const web=await f.api('/api/session?'+new URLSearchParams({threadId,view:'1'}));
    assert.ok(!web.body.deliveryMessages?.length);
    assert.equal(web.body.session.messages.filter(row=>row.turnId===terminal.turnId && row.text==='隔离夹具回复').length,1);
  } finally {
    release.resolve();
    await posted;
  }
});

for (const employee of [false, true]) {
  test(`restart before native acceptance preserves the original choice and restores A for the next send (${employee ? 'employee' : 'ordinary'})`, async t => {
    const f = await modelWorkflow(t);
    const worker = f.registry.require(f.workers[0].id);
    const threadId = employee ? worker.mainThreadId : f.ordinaryId;
    const conversationId = employee ? worker.conversationId : '';
    const B = {model:'ccswitch_b::fixture-b',reasoningEffort:'low',...(!employee && {continueCurrent:true})};
    const send = body => f.api('/api/session/message',{threadId,conversationId,...body});
    const finish = async () => {
      const run = f.controls.starts.at(-1);
      await f.clients.get(run.provider).finish(run.threadId);
      return run;
    };
    assert.equal((await send({submissionId:'completed-A',text:'first A'})).status,202);
    const A = await finish();
    assert.equal(A.model,'fixture-a');

    // Persist the same writes as a send stopped after selecting B and before turn/start.
    const submissionId = 'crash-before-acceptance';
    const text = 'original B after restart';
    const fingerprint = JSON.stringify({threadId,conversationId,text,attachmentIds:[],modelSettings:B});
    f.submissions.begin({submissionId,threadId,fingerprint,delivery:{text,attachments:[],modelSettings:B}});
    await f.submissions.flush();
    if (employee) {
      await f.runtime.updateModelSettings(worker.id,{model:B.model,reasoningEffort:B.reasoningEffort},{selectionSubmission:submissionId});
    } else {
      await f.ordinary.updateModel(threadId,B.model,{reasoningEffort:B.reasoningEffort,selectionSubmission:submissionId,continueSubmission:submissionId});
    }
    await f.restart();
    assert.equal(f.providers.executionRecords.submission(threadId,submissionId),null);
    assert.equal(f.submissions.get(submissionId).state,'pending');

    // Incomplete native evidence leaves the original pending, with no new turn.
    f.controls.partialRecovery = true;
    const pending = await send({submissionId,text,modelSettings:B,retryUnaccepted:true});
    assert.equal(pending.body.status,'pending',JSON.stringify(pending.body));
    assert.equal((await send({submissionId:'wait-for-proof',text:'wait for proof'})).status,409);
    assert.equal(f.controls.starts.length,1);
    f.controls.partialRecovery = false;

    if (employee) {
      // A status check can reconcile the receipt first; the MCP send must still restore A.
      const status = await f.api('/api/session/submission?'+new URLSearchParams({threadId,conversationId,submissionId}));
      assert.equal(status.body.status,'failed',JSON.stringify(status.body));
      const next = await f.call('message_submit',{project:worker.projectKey,thread:threadId,submissionId:'next-after-restart',text:'next actual A'});
      assert.equal(next.status,'inProgress',JSON.stringify(next));
    } else {
      // The normal web send also reconciles without a prior successful status check.
      const next = await send({submissionId:'next-after-restart',text:'next actual A'});
      assert.equal(next.status,202,JSON.stringify(next.body));
    }
    const nextRun = await finish();
    assert.deepEqual([nextRun.provider,nextRun.model,nextRun.effort],[A.provider,A.model,A.effort]);
    const failed = f.submissions.get(submissionId);
    assert.equal(failed.state,'failed');
    assert.equal(failed.fingerprint,fingerprint);
    assert.deepEqual(failed.delivery.modelSettings,B);
    const retry = await send({submissionId,text,modelSettings:B,retryUnaccepted:true});
    assert.equal(retry.status,202,JSON.stringify(retry.body));
    const retryRun = await finish();
    assert.deepEqual([retryRun.provider,retryRun.model,retryRun.effort],['ccswitch_b','fixture-b','low']);
    assert.equal(f.controls.starts.length,3);
    const view = await f.api('/api/session?'+new URLSearchParams({threadId,conversationId}));
    const result = await f.call('message_list',{project:employee ? worker.projectKey : 'ordinary',thread:threadId,submissionId});
    assert.equal(view.body.messages.filter(row=>row.submissionId===submissionId).length,1);
    assert.equal(result.messages.filter(row=>row.role==='assistant' && row.text==='隔离夹具回复').length,1);
  });
}
