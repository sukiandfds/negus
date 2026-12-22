import test from 'node:test';
import assert from 'node:assert/strict';
import { modelWorkflow, migrationTargets, vip } from './model-workflow.fixture.mjs';
import { selectTaskRoute } from '../server/tasks/model-policy.mjs';
import { createNativeTaskRuntime } from '../server/tasks/native-task-runtime.mjs';

test('MCP model summary matches the full UI catalog and defaults with either detail filter', async t => {
  const f = await modelWorkflow(t), project = 'worker-1';
  const rows = (await f.api('/api/models')).body;
  const expected = (await f.api('/api/model-defaults')).body;
  const list = await f.call('model_list',{project});
  const {summary,models} = list;
  const compact = await f.call('model_list',{project,summary:true});
  assert.deepEqual(compact.summary,summary);
  assert.equal(compact.models,undefined);
  const all = await f.call('model_list',{project,includeUnavailable:true});
  const channels = await f.call('channel_list',{project});
  for (const result of [list,channels]) {
    assert.deepEqual(result.defaults.configured,expected);
    assert.match(result.meaning,/isCurrent.*CC Switch.*codexInUse.*defaults.configured/);
  }
  assert.deepEqual(summary,all.summary);
  assert.deepEqual(summary.default,{model:expected.model,effort:expected.effort});
  assert.equal(summary.total,rows.length);
  assert.equal(summary.available,models.length);
  assert.equal(summary.unavailable,rows.length-models.length);
  assert.deepEqual(all.models.map(m=>m.model),rows.map(m=>m.model));
  assert.deepEqual(summary.providers.flatMap(p => p.models.map(m => [p.modelProviderId,p.name,p.available,m])),
    rows.map(r => [r.modelProviderId,r.providerDisplayName,r.available,r.model.split('::').at(-1)]));
  for (const p of summary.providers) assert.equal(p.count,p.models.length);
});

test('A–D: live submission 402 without turn, durable read, same-channel retry after restart', async t => {
  const f=await modelWorkflow(t), id=f.ids['fixture-1'], project='worker-1', other=f.ids['fixture-0'];
  const identity=f.registry.require('fixture-1').conversationId;
  const args={project,thread:id}, pick={...args,model:'fixture-b',modelProviderId:'ccswitch_b'};
  const policy={defaultModel:'fixture-a',reasoningEffort:'high',channels:['a','alias','b','c'].map(name=>({name}))};
  // The conversation decides its own project. An unknown one is rejected.
  assert.equal((await f.call('conversation_model_get',{project,thread:other})).current.model,'fixture-a');
  assert.equal((await f.call('conversation_model_set',{...pick,thread:'missing'})).isError,true);
  const defaults=(await f.call('model_defaults_get',{project}));
  assert.deepEqual(defaults.configured,(await f.api('/api/model-defaults')).body);
  assert.equal((await f.call('conversation_model_get',args)).current.model,'fixture-a');
  assert.equal((await selectTaskRoute(f.providers,{model:'fixture-a',modelProviderId:'ccswitch_a'},{policy})).modelProviderId,'ccswitch_a');
  const ordinary=(submissionId,text,attachmentIds)=>f.api('/api/session/message',{threadId:id,conversationId:identity,submissionId,text,attachmentIds});
  f.controls.failStart=Object.assign(Error('request refused: token=fixture-private-value'),{httpStatus:402,statusCode:502});
  const a=await ordinary('first-402','这条提交在分配轮次前失败',['fixture-file']);
  assert.equal(a.status,502);
  assert.match(a.body.error,/402/);
  assert.doesNotMatch(JSON.stringify(a.body),/fixture-private-value/);
  assert.equal(f.controls.starts.length,1);
  const getMessages=async()=> (await f.call('message_list',args)).messages;
  const first=(await getMessages()).find(m=>m.submissionId==='first-402');
  assert.equal(first.state,'failed');
  assert.equal(first.failure.turnId,'');
  assert.equal(first.failure.billingChannelId,f.providers.channelContext(first.failure.modelProviderId).billingChannelId);
  assert.equal(first.systemNotice,'计费渠道余额不足（402）');
  assert.match(first.text,/分配轮次前失败/);
  const body=await f.api('/api/session?threadId='+id+'&conversationId='+identity);
  const original=body.body.messages.find(m=>m.submissionId==='first-402');
  assert.equal(original.deliveryState,'failed');
  assert.equal(original.attachments[0].url,'/api/media/fixture-file');
  assert.doesNotMatch(JSON.stringify(original),/private-fixture/);
  await f.restart();
  assert.deepEqual((await getMessages()).find(m=>m.submissionId==='first-402'),first);
  const channels=(await f.call('channel_list',{project})).channels;
  for(const alias of ['ccswitch_a','ccswitch_alias'])
    assert.equal(channels.find(c=>c.modelProviderId===alias).available,true);
  const catalog=(await f.api('/api/model-channels')).body;
  assert.ok((catalog.channels ?? catalog).some(c=>c.id==='alias' && c.switchable));
  f.controls.failStart=Object.assign(Error('insufficient balance'),{httpStatus:402,statusCode:502});
  const retry=await ordinary('retry-402','同配置再次发送');
  assert.equal(retry.status,502);
  assert.match(retry.body.error,/402/);
  f.controls.failStart=null;
  const recovered=await ordinary('recovered-402','原配置恢复后重试');
  assert.equal(recovered.status,202);
  const last=f.controls.starts.at(-1);
  assert.equal(last.provider,f.controls.starts[0].provider);
  await f.clients.get(last.provider).finish(last.threadId,null,'原渠道已回复');
  assert.equal((await getMessages()).find(m=>m.submissionId==='first-402').state,'failed');
  assert.equal((await f.call('conversation_model_set',pick)).state,'pending_application');
  f.controls.failStart=null;
  const sent=await ordinary('later-send','切换后继续处理原文');
  assert.equal(sent.status,202);
  assert.equal(f.controls.starts.at(-1).provider,'ccswitch_b');
  assert.equal(f.controls.starts.at(-1).model,'fixture-b');
  assert.ok((await getMessages()).some(m=>m.submissionId==='later-send'&&m.state==='running'));
  const provider=f.clients.get('ccswitch_b'), native=f.controls.starts.at(-1).threadId;
  const balance={message:'402: fixture-private-value',httpStatus:402};
  provider.notice(native,'retired-turn',balance);
  provider.notice(native,sent.body.turnId,balance,true);
  assert.equal((await getMessages()).find(m=>m.submissionId==='later-send').state,'running');
  provider.notice(native,sent.body.turnId,{message:'quoted prior 402: fixture-private-value',httpStatus:429});
  assert.equal((await getMessages()).find(m=>m.submissionId==='later-send').failure.code,'rate_limit');
  await provider.finish(native,{message:'generic terminal failure'});
  assert.equal((await getMessages()).find(m=>m.submissionId==='later-send').failure.code,'rate_limit');
  assert.equal(f.providers.channelAvailability('ccswitch_b').available,true);
  assert.equal((await getMessages()).find(m=>m.submissionId==='first-402').state,'failed');
  assert.deepEqual((await f.call('model_defaults_get',{project})).configured,defaults.configured);
  await f.replaceChannelList('ccswitch_a','ccswitch_second_alias');
  await f.restart();
  for(const id of ['current','ccswitch_alias','ccswitch_second_alias']) assert.equal(f.providers.channelAvailability(id).available,true);
  assert.doesNotMatch(JSON.stringify(await f.call('channel_list',{project})),/billingAccountId|fake-a/);
});

test('system notices exposed by the interface and message_list share restart and default-route sources', async t => {
  const f = await modelWorkflow(t);
  const thread = f.ordinaryId;
  const args = { project: 'ordinary', thread };
  f.execution.publishStatus(thread, { phase: 'submitted', label: '指令已发送，正在连接 Codex', active: true });
  f.execution.publishStatus(thread, {
    phase: 'interrupted', label: '项目服务已重启，上一任务已中断', interruptionReason: 'serviceRestart', notices: [], active: false,
  });
  const readStatus = f.execution.getStatus;
  // The restored state carries the reason after a real restart.
  f.execution.getStatus = id => ({ ...readStatus(id), interruptionReason: 'serviceRestart' });
  const uiRestart = await f.api(`/api/session?threadId=${thread}&view=1`);
  const apiRestart = await f.call('message_list', args);
  assert.equal(uiRestart.body.status.label, '项目服务已重启，上一任务已中断');
  assert.deepEqual(apiRestart.systemNotices, ['项目服务已重启，上一任务已中断']);

  f.execution.getStatus = readStatus;
  f.execution.publishStatus(thread, {
    phase: 'failed', label: 'Codex 启动任务失败', detail: '请指定本次任务模型，或先保存 Negus 默认配置', active: false,
  });
  const uiDefault = await f.api(`/api/session?threadId=${thread}&view=1`);
  const apiDefault = await f.call('message_list', args);
  assert.equal(uiDefault.body.status.detail, '请指定本次任务模型，或先保存 Negus 默认配置');
  assert.deepEqual(apiDefault.systemNotices, ['请指定本次任务模型，或先保存 Negus 默认配置']);
});

test('error before start response binds only to the confirmed submission, for browser sends and task execution', async t=>{
  const f=await modelWorkflow(t);
  const error={message:'quoted prior 402: fixture-private-value',codexErrorInfo:{httpConnectionFailed:{httpStatusCode:408}}};
  f.controls.earlyError=error;
  const direct=f.registry.require('fixture-0'), directArgs={project:'worker-0',thread:direct.mainThreadId};
  for(const [args,conversationId] of [[directArgs,direct.conversationId],[{project:'ordinary',thread:f.ordinaryId},undefined]]) {
    const submissionId='early-'+args.project;
    const response=await f.api('/api/session/message',{threadId:args.thread,conversationId,submissionId,text:'原提交仍可找回'});
    assert.equal(response.status,202,JSON.stringify(response.body));
    const {messages:[failed]}=await f.call('message_list',{...args,submissionId});
    assert.equal(failed.state,'failed');
    assert.equal(failed.failure.code,'timeout');
    assert.equal(failed.failure.turnId,response.body.turnId);
    assert.doesNotMatch(JSON.stringify(failed),/fixture-private-value/);
  }
  assert.equal(f.providers.channelAvailability('current').available,true);
  let notice;
  const client={subscribe(fn){notice=fn;return ()=>{};},async request(method){
    assert.equal(method,'turn/start');
    for(const turnId of ['old','new'])notice({method:'error',params:{threadId:'task-thread',turnId,willRetry:false,
      error:turnId==='old'?{httpStatusCode:402}:error}});
    await Promise.resolve();
    return {turn:{id:'new',status:'inProgress'}};
  }};
  const runtime=createNativeTaskRuntime({modelProviders:f.providers,
    resolve:async()=>({client,threadId:'task-thread',input:[],modelExecution:{modelProviderId:'ccswitch_b',model:'fixture-b'}})});
  const task={id:'task-early',source:{messageId:'source-post'},modelProviderId:'ccswitch_b',runtime:{}};
  const result=await runtime.execute(task,{signal:new AbortController().signal,checkpoint:async()=>{},started:async()=>{}});
  assert.equal(result.status,'failed');
  await f.restart();
  const recorded=f.providers.executionRecords.task(task.id);
  assert.equal(recorded.submissionId,'source-post');
  assert.equal(recorded.turnId,'new');
  assert.equal(recorded.code,'timeout');
  assert.equal(recorded.billingChannelId,'ccswitch_b');
  assert.equal(f.providers.channelAvailability('ccswitch_b').available,true);
});

test('three isolated employee migrations and failed handoff preserve thread, identity, history and audit', async t => {
  const f=await modelWorkflow(t);
  const read=(p,id)=>f.call('message_list',{project:p,thread:id});
  for(const [i,employee] of f.workers.entries()) {
    const thread=f.ids[employee.id], project=employee.projectKey;
    const original=f.registry.require(employee.id);
    const {model,effort}=migrationTargets[i];
    const args={project,thread}, pick={...args,model,effort,modelProviderId:vip};
    let displaced;
    if(i===2) {
      displaced=await f.call('conversation_model_set',{...pick,model:'gpt-6.2-sol',effort:'high'});
      assert.equal(displaced.state,'pending_application');
    }
    const pending=await f.call('conversation_model_set',pick);
    assert.equal(pending.state,'pending_application');
    assert.deepEqual(pending.next,{model,modelProviderId:vip,reasoningEffort:effort});
    assert.equal((await f.call('conversation_model_get',args)).current.modelProviderId,'current');
    if(displaced)assert.ok((await f.providers.modelEvents.events.history(project))
      .some(e=>e.callId===displaced.callId&&e.state==='superseded'));
    const attempt=submissionId=>f.api('/api/session/message',{threadId:thread,conversationId:original.conversationId,text:'续聊 '+employee.name,submissionId});
    if(i===1) {
      f.controls.failThreadStart=vip;
      assert.ok((await attempt('handoff-failed')).status>=400);
      const failed=await f.call('conversation_model_get',args);
      assert.equal(failed.current.modelProviderId,'current');
      assert.equal(failed.next.modelProviderId,vip);
      assert.equal(f.registry.require(employee.id).runtimeThreadIds.length,0);
      assert.ok((await read(project,thread)).messages.some(m=>m.text==='原历史 '+employee.name));
      assert.ok((await f.providers.modelEvents.events.history(project)).some(e=>e.state==='apply_failed'));
      f.controls.failThreadStart=null;
    }
    const sent=await attempt('after-'+i);
    assert.equal(sent.status,202);
    assert.equal(sent.body.threadId,thread);
    const native=f.controls.starts.at(-1);
    assert.equal(native.provider,vip);
    assert.equal(native.model,model);
    assert.equal(native.effort,effort);
    assert.notEqual(native.threadId,thread);
    assert.equal(f.registry.require(employee.id).conversationId,original.conversationId);
    assert.equal(f.registry.require(employee.id).mainThreadId,thread);
    const messages=await read(project,thread);
    assert.ok(messages.messages.some(m=>m.text==='原历史 '+employee.name));
    const during=await f.call('conversation_model_get',args);
    assert.equal(during.lastSuccessfulSettings.model,'fixture-a');
    assert.equal(during.lastSuccessfulSettings.modelProviderId,'current');
    await f.clients.get(vip).finish(native.threadId);
    const rows=await f.providers.modelEvents.events.history(project);
    const selected=rows.find(e=>e.state==='pending_application'&&e.callId===pending.callId);
    const applied=rows.find(e=>e.state==='applied');
    assert.equal(selected.callId,applied.callId);
    assert.equal(applied.actor,'00');
    assert.equal(applied.objectId,thread);
    assert.equal(applied.modelChange.previous.modelProviderId,'current');
    assert.deepEqual(applied.modelChange.next,{model,modelProviderId:vip,reasoningEffort:effort});
    assert.ok(applied.modelChange.credentialId);
  }
  await f.restart();
  for(const [i,employee] of f.workers.entries()) {
    const original=f.registry.require(employee.id);
    const args={project:employee.projectKey,thread:f.ids[employee.id]};
    const selection=await f.call('conversation_model_get',args);
    assert.equal(selection.current.modelProviderId,vip);
    assert.equal(selection.lastSuccessfulSettings.model,migrationTargets[i].model);
    assert.equal(selection.lastSuccessfulSettings.reasoningEffort,migrationTargets[i].effort);
    assert.equal((await f.call('conversation_model_set',{...args,...{model:'fixture-a',modelProviderId:'current',effort:'high'}})).state,'pending_application');
    const rollback=await f.api('/api/session/message',{threadId:args.thread,conversationId:original.conversationId,
      submissionId:'rollback-'+i,text:'隔离反向切回'});
    assert.equal(rollback.status,202,JSON.stringify(rollback.body));
    assert.equal(rollback.body.threadId,args.thread);
    const native=f.controls.starts.at(-1);
    assert.equal(native.provider,'current');
    assert.equal(native.model,'fixture-a');
    assert.equal(native.effort,'high');
    assert.equal(f.registry.require(employee.id).conversationId,original.conversationId);
    assert.ok((await read(args.project,args.thread)).messages.some(m=>m.text==='原历史 '+employee.name));
    await f.clients.get('current').finish(native.threadId);
  }
});

test('ordinary existing conversation through MCP then the normal send route keeps its public ID and last good model', async t=>{
  const f=await modelWorkflow(t), thread=f.ordinaryId, args={project:'ordinary',thread};
  const get=()=>f.call('conversation_model_get',args);
  const before=await get();
  assert.equal(before.current.model,'fixture-a');
  assert.equal(before.lastSuccessfulSettings.model,'fixture-a');
  assert.equal((await f.call('conversation_model_set',{...args,model:'fixture-b',modelProviderId:'ccswitch_b',effort:'high'})).state,'pending_application');
  const submit=(submissionId,text)=>f.api('/api/session/message',{threadId:thread,submissionId,text});
  f.controls.failThreadStart='ccswitch_b';
  assert.ok((await submit('ordinary-failure','普通接续失败')).status>=400);
  assert.equal((await get()).current.modelProviderId,'current');
  assert.equal((await get()).lastSuccessfulSettings.model,'fixture-a');
  assert.equal(f.controls.starts.length,0);
  const failed=(await f.call('message_list',{...args,submissionId:'ordinary-failure'})).messages[0];
  assert.equal(failed.failure.code,'timeout');
  assert.equal(f.providers.channelAvailability('ccswitch_b').available,true);
  f.controls.failThreadStart=null;
  const sent=await submit('ordinary-success','继续原对话');
  assert.equal(sent.status,202);
  assert.equal(sent.body.threadId,thread);
  assert.notEqual(f.controls.starts.at(-1).threadId,thread);
  assert.equal(f.controls.starts.at(-1).provider,'ccswitch_b');
  assert.equal(f.controls.starts.at(-1).model,'fixture-b');
  assert.equal((await get()).lastSuccessfulSettings.model,'fixture-a');
  assert.ok((await f.call('message_list',args)).messages.some(m=>m.text==='普通对话保留此历史'));
  await f.clients.get('ccswitch_b').finish(f.controls.starts.at(-1).threadId);
  const selected = await get();
  for (const settings of [selected.current, selected.next, selected.lastSuccessfulSettings]) {
    assert.equal(settings.model, 'fixture-b');
    assert.equal(settings.modelProviderId, 'ccswitch_b');
  }
  assert.equal(selected.lastSuccessfulSettings.providerName, 'b');
  assert.equal(selected.lastSuccessfulSettings.reasoningEffort, 'high');
});

test('browser send routes: public history stays readable and only the first accepted turn receives details', async t => {
  const { mkdir, writeFile, readFile } = await import('node:fs/promises');
  const { createHash } = await import('node:crypto');
  const path = await import('node:path');
  const f = await modelWorkflow(t);
  const fixtureEmployee = f.workers[0].id;
  const employeeThread = f.ids[fixtureEmployee];
  const conversationId = f.registry.require(fixtureEmployee).conversationId;
  // Older topics fold into weeks and months. Yesterday's stay in the daily view.
  const now = new Date(Date.now() - 86400000);
  const day = new Intl.DateTimeFormat('en-CA').format(now);
  const detail = { id:'old-topic', at:now.toISOString(), title:'隔离事项', stage:'已验证',
    summary:'定向验证通过', mainline:'这里不自动发送', requirement:'FEAT-001#model',
    actions:[{kind:'change',text:'保留历史',ref:'route.mjs:read'},{kind:'commit',text:'提交已完成',ref:'abc1234'},
      {kind:'command',text:'DO_NOT_SEND_COMMAND_LOG',ref:'raw-command'}], turnIds:['old-ordinary'] };
  const topicPath = id => path.join(f.root,'runtime','conversation-topics',createHash('sha256').update(id).digest('hex'),'topics.json');
  const topicFile=topicPath(f.ordinaryId);
  await mkdir(path.dirname(topicFile),{recursive:true}); await writeFile(topicFile,JSON.stringify([detail]));
  const cases = [
    {id:f.ordinaryId, label:'普通', query:'', scope:{}, project:'ordinary', expected:[{
      id:`daily:${day}:product`,at:detail.at,title:'产品推进',kind:'daily',day,category:'product',stage:detail.stage,summary:detail.summary,requirement:detail.requirement,actions:detail.actions.slice(0,2).map(action=>({...action,at:null})),
    }]},
    {id:employeeThread, label:'员工', query:'&conversationId='+conversationId, scope:{conversationId}, project:'worker-0', expected:[]},
  ];
  for (const {id,label,query,scope,project,expected} of cases) {
    const model='ccswitch_b::fixture-b', submissionId=label+'-handoff';
    const select=()=>f.api('/api/session/model',{threadId:id,model,reasoningEffort:'high',...scope,...(!query && {continueSubmission:submissionId})});
    const send=(text,submissionId,retryUnaccepted=false)=>f.api('/api/session/message',{threadId:id,text,submissionId,...scope,retryUnaccepted});
    const read=(suffix='')=>f.api('/api/session?threadId='+id+query+suffix);
    const text=label+'：本次输入';
    const firstSettings=await select();
    assert.equal(firstSettings.status,200, JSON.stringify(firstSettings.body));
    if (!query) assert.equal(firstSettings.body.switched,true);
    f.controls.failStart=Error('fixture acceptance rejected');
    const rejected=await send(text,submissionId);
    assert.ok(rejected.status>=400);
    f.controls.failStart=null;
    const first=f.controls.starts.at(-1);
    assert.notEqual(first.threadId,id);
    await f.restart();
    const pending=(await read()).body.messages.find(m=>m.submissionId===submissionId);
    assert.equal(pending?.deliveryState,'failed');
    assert.equal(pending?.modelSwitch,model);
    const apiPending=(await f.call('message_list',{project,thread:id,submissionId})).messages[0];
    assert.equal(apiPending.systemNotice,'模型切换失败');
    assert.equal((await send(text,submissionId)).status,409,'ordinary replay of failed receipt does not run');
    assert.equal((await select()).status,200);
    f.controls.dropStartResponse=true;
    const receipts=await Promise.all([send(text,submissionId,true),send(text,submissionId,true)]);
    f.controls.dropStartResponse=false;
    assert.deepEqual(receipts.map(r=>r.status),[202,202]);
    const { replayed: firstReplay, ...firstReceipt } = receipts[0].body;
    const { replayed: secondReplay, ...secondReceipt } = receipts[1].body;
    assert.deepEqual(firstReceipt, secondReceipt);
    assert.equal([firstReplay, secondReplay].filter(Boolean).length, 1);
    const accepted=f.controls.starts.at(-1);
    assert.equal(accepted.threadId,first.threadId);
    assert.equal(accepted.provider,'ccswitch_b');
    for (const attempt of [first,accepted]) {
      assert.deepEqual(attempt.input,[{type:'text',text,text_elements:[]}]);
      assert.deepEqual(JSON.parse(attempt.additionalContext['negus.conversationHandoff'].value),expected);
      const serialized=JSON.stringify(attempt);
      assert.doesNotMatch(serialized,/原中途回复|原引用内容|DO_NOT_SEND_COMMAND_LOG|这里不自动发送|最近话题/);
    }
    assert.equal(f.controls.starts.filter(turn=>turn.clientUserMessageId===submissionId).length,2);
    const access=JSON.parse(accepted.additionalContext['negus.topicRecall'].value);
    assert.equal(access.已有话题路径,topicPath(id));
    const draft=JSON.parse(accepted.additionalContext['negus.topics'].value).本轮话题草稿路径;
    if (query) await writeFile(draft,JSON.stringify({title:'员工新话题',mainline:'稳定作用域',summary:'完成首轮'}));
    await f.clients.get('ccswitch_b').finish(accepted.threadId);
    if (query) {
      const rows=await Promise.race([readFile(topicPath(id),'utf8').catch(async error=>{
        if(error.code!=='ENOENT') throw error;
        for(let i=0;i<30;i++) {
          await new Promise(r=>setTimeout(r,5));
          const content=await readFile(topicPath(id),'utf8').catch(()=>null);
          if(content)return content;
        }
        throw Error('话题未写入公共会话');
      })]);
      assert.equal(JSON.parse(rows)[0].title,'员工新话题');
      const details=await f.api('/api/session/status-panel?threadId='+id+query+'&section=topics');
      assert.equal(details.body[0].title,'员工新话题');
    }
    await f.restart();
    const repeated=await send(text,submissionId,true);
    assert.equal(repeated.body.turnId,receipts[0].body.turnId);
    assert.equal(f.controls.starts.filter(turn=>turn.clientUserMessageId===submissionId).length,2);
    const refreshed=await read();
    assert.equal(refreshed.status,200);
    assert.equal(refreshed.body.threadId,id);
    assert.equal(refreshed.body.messages.filter(m=>m.text===text).length,1);
    assert.ok(refreshed.body.messages.some(m=>m.phase==='commentary' && m.text===label+'原中途回复'));
    assert.ok(refreshed.body.messages.some(m=>m.role==='user' && m.text.includes('> 原引用内容')));
    const latest=await read('&limit=2');
    assert.equal(latest.body.hasMore,true);
    const older=await read('&limit=10&beforeMessageId='+encodeURIComponent(latest.body.messages[0].id));
    assert.ok(older.body.messages.some(m=>m.phase==='commentary' && m.text===label+'原中途回复'));
    await select();
    const again=await send(label+'：同线程下一条',label+'-same');
    assert.equal(again.status,202,JSON.stringify(again.body));
    const next=f.controls.starts.at(-1);
    assert.equal(next.threadId,accepted.threadId);
    assert.equal(next.additionalContext['negus.conversationHandoff'],undefined);
    await f.clients.get('ccswitch_b').finish(next.threadId);
    assert.equal((await f.call('conversation_model_get',{project,thread:id})).current.modelProviderId,'ccswitch_b');
  }
  assert.equal(f.controls.created.length,2);
  assert.deepEqual(f.controls.compacts,[]);
  assert.ok(f.controls.created.every(params=>!params.path && !params.threadId.includes('old-')));
});
