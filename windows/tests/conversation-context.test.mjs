import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {conversationContext} from '../server/conversations/conversation-context.mjs';
import {conversationPrompt, modelContext} from '../server/conversations/conversation-prompt.mjs';
import {startDirectTurn} from '../server/conversations/conversation-provider-handoff.mjs';
import {readStoredTopics, topicWriter, updateTopicFromEvent} from '../server/status-panel/topics.mjs';
import {resumeWithContinuity} from '../server/execution/app-server-client.mjs';

test('unchanged turns, two chats, profile edits, failed delivery, clearing and compaction', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'negus-profile-'));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const session = conversationContext(root);
  const file = path.join(root,'USER_PROFILE.md');
  const send = (id, fail=false) => session.send('turn/start',{
    threadId:id, developerInstructions:conversationPrompt(),
    additionalContext:{...modelContext('model'), other:{kind:'application',value:'keep'}}
  }, async (_, p) => { if (fail) throw Error('refused'); return p.additionalContext; });
  await fs.writeFile(file,'第一版');
  for(const id of ['front','employee']) {
    assert.match((await send(id))['negus.profile'].value,/第一版/);
    for(let i=0;i<2;i++) assert.deepEqual(Object.keys(await send(id)),['other']);
  }
  await fs.writeFile(file,'第二版');
  await assert.rejects(send('front',true),/refused/);
  for(const id of ['front','employee']) {
    assert.match((await send(id))['negus.profile'].value,/第二版/);
    assert.deepEqual(Object.keys(await send(id)),['other']);
  }
  session.reset('employee');
  assert.match((await send('employee'))['negus.profile'].value,/第二版/);
  await fs.unlink(file);
  assert.match((await send('front'))['negus.profile'].value,/清空/);
  assert.deepEqual(Object.keys(await send('front')),['other']);
});

test('audit-only edits do not resend the profile or hide dates in the actual rule', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-audit-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const context = conversationContext(root);
  const file = path.join(root, 'USER_PROFILE.md');
  const send = () => context.send('turn/start', {threadId:'chat',developerInstructions:'role'},
    async (_, params) => params.additionalContext?.['negus.profile']?.value);
  const rule = '保留会议日期（2026-12-16）';
  const original = '## 纠正沉淀\n- ' + rule + '（2026-12-16，OPS-20261216-01）\n## 其他\n- 原文（2026-12-16，DOC-20261216-01）';
  await fs.writeFile(file, original);
  const initial = await send();
  assert.ok(initial.includes(rule) && initial.includes('DOC-20261216-01'));
  assert.ok(!initial.includes('OPS-20261216-01'));
  assert.equal(await fs.readFile(file, 'utf8'), original);
  await fs.writeFile(file, original.replace('OPS-20261216-01', 'OPS-20261216-01，OPS-20261216-02'));
  assert.equal(await send(), undefined);
  await fs.writeFile(file, original.replace('会议日期', '会议地点'));
  assert.match(await send(), /会议地点/u);
});

test('returning by topic id keeps the published summary and a partial checkpoint survives interruption', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-topic-update-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const writer = topicWriter(root);
  async function record(turn, item, status) {
    const {draft} = await writer.prepare('chat');
    writer.bind('chat', turn, draft);
    await writer.put('chat', turn, item);
    await writer.finish('chat', turn, status);
  }
  const original = {title:'速度', mainline:'日常任务', summary:'原结果'};
  await record('one', original, 'completed');
  await record('two', {id:'one'}, 'completed');
  const [same] = await readStoredTopics(root, 'chat');
  assert.equal(same.summary, original.summary);
  await record('three', {id:'one', summary:'已提速', confirmed:true}, 'interrupted');
  const rows = await readStoredTopics(root, 'chat');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, original.title);
  assert.equal(rows[0].mainline, original.mainline);
  assert.equal(rows[0].summary, '已提速');
  assert.deepEqual(rows[0].turnIds, ['one','two','three']);
});

test('the next turn uses its own draft and pure profile additions; confirmed records stay live', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-topic-context-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const context = conversationContext(root), topics = topicWriter(root);
  const profile = path.join(root, 'USER_PROFILE.md');
  const original = '## 纠正沉淀\n- 保留用户原话';
  await fs.writeFile(profile, original);
  const id = 'ordinary';
  let delivered, turnNumber = 0;
  const client = {
    subscribe: () => () => {},
    request: (method, params) => context.send(method, params, async (_, value) => {
      delivered = value.additionalContext;
      return {turn:{id:String(++turnNumber)}};
    }),
  };
  const send = async () => {
    const {turn} = await startDirectTurn(client, {threadId:id, developerInstructions:'role',
      input:[{type:'text', text:'原消息'}]}, {topics});
    const fields = JSON.parse(delivered['negus.topics'].value);
    return {turn:turn.id, draft:fields.本轮话题草稿路径, guidance:fields.记录要求,
      recall:delivered['negus.topicRecall']?.value, profile:delivered['negus.profile']?.value};
  };
  const first = await send();
  assert.match(first.guidance, /confirmed:true.*画像候选/u);
  assert.match(first.recall, /已有话题路径/u);
  assert.ok(first.profile.endsWith(original));
  await topics.finish(id, first.turn, 'completed');

  const addition = '- 保留本轮准确的草稿路径（本次新增）';
  await fs.appendFile(profile, '\n' + addition + '\n');
  const next = await send();
  assert.notEqual(next.draft, first.draft);
  assert.match(next.guidance, /沿用.*本轮/u);
  assert.equal(next.recall, undefined);
  assert.equal(next.profile, '用户画像新增内容（本会话此前有效的用户偏好继续适用）：\n' + addition);
  await fs.writeFile(next.draft, JSON.stringify({title:'本轮决定', mainline:'记录决定', summary:'已核对', confirmed:true}));
  await updateTopicFromEvent(topics, id, 'item/completed', {
    turnId:next.turn, item:{type:'commandExecution'},
  });
  assert.deepEqual((await readStoredTopics(root, id)).map(row => row.title), ['本轮决定']);
  await topics.finish(id, next.turn, 'interrupted');

  // Changing an existing line, even when the old first line is its prefix, is a replacement.
  await fs.writeFile(profile, original + '的准确日期\n' + addition);
  const replacement = await send();
  assert.match(replacement.profile, /^当前用户偏好.*替代/u);
  assert.match(replacement.profile, /保留用户原话的准确日期/u);
  await topics.finish(id, replacement.turn, 'completed');
});

test('history changes, failed delivery and compaction during submission restore complete context', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-context-reset-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const context = conversationContext(root);
  const file = path.join(root, 'USER_PROFILE.md');
  await fs.writeFile(file, '- 原偏好');
  const send = ({id='thread', cwd=root, path='new.json', submit}={}) => context.send('turn/start', {
    threadId:id, cwd, developerInstructions:'role', additionalContext:{
      'negus.topics':{kind:'application', value:JSON.stringify({本轮话题草稿路径:path, 记录要求:'完整话题规则'})},
      'negus.topicRecall':{kind:'application', value:'话题索引'},
      'negus.conversationHandoff':{kind:'application', value:'原交接记录'},
    },
  }, async (_, value) => {
    await submit?.();
    return value.additionalContext;
  });
  const full = value => {
    assert.match(value['negus.profile'].value, /^当前用户偏好.*\n- 原偏好/u);
    assert.match(value['negus.topics'].value, /完整话题规则/u);
    assert.equal(value['negus.topicRecall'].value, '话题索引');
    assert.equal(value['negus.conversationHandoff'].value, '原交接记录');
  };
  full(await send());
  full(await send({id:'new-thread'}));
  for (const method of ['thread/unsubscribe','thread/compact/start','thread/revert','turn/interrupt']) {
    await context.send(method, {threadId:'thread'}, async () => {});
    full(await send());
  }
  full(await send({cwd:path.join(root, 'another-project')}));
  full(await send());
  await fs.appendFile(file, '\n- 新增偏好');
  await assert.rejects(send({submit:() => { throw Error('lost receipt'); }}), /lost receipt/u);
  const retried = await send();
  full(retried);
  assert.match(retried['negus.profile'].value, /新增偏好/u);

  await send({submit:() => context.observe({method:'item/completed',
    params:{threadId:'thread', item:{type:'contextCompaction'}}})});
  full(await send());
  context.observe({method:'turn/completed', params:{threadId:'thread', turn:{status:'failed'}}});
  full(await send());
  await fs.unlink(file);
  context.reset();
  assert.match((await send())['negus.profile'].value, /已清空/u);
  assert.equal((await send())['negus.profile'], undefined);
});

test('per-send resume keeps the revision only for the same native session', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-context-resume-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  await fs.writeFile(path.join(root, 'USER_PROFILE.md'), '- 原偏好');
  const context = conversationContext(root);
  const thread = {id:'public', sessionId:'warm', path:'/unchanged/rollout.jsonl', status:{type:'idle'}};
  const resume = (reply, options={}) => {
    const {params, loaded=[true,true], retry=false} = options;
    const calls = [], probes = [...loaded];
    const recover = async (method, actual, report) => {
      const request = async (method, actual) => {
        calls.push([method, actual.path]);
        if (retry && method === 'thread/resume' && !actual.path) {
          throw Error('cannot resume running thread public with stale path: requested `old`, active `new`');
        }
        return {thread:reply};
      };
      assert.equal(method, 'thread/resume');
      return resumeWithContinuity(actual, request, new Set([thread.id]), async () => probes.shift(), report || (() => {}));
    };
    return context.send('thread/resume', {threadId:thread.id, excludeTurns:true, ...params}, recover).then(() => calls);
  };
  const send = () => context.send('turn/start', {threadId:thread.id, developerInstructions:'role',
    additionalContext:{'negus.topics':{kind:'application',
      value:JSON.stringify({本轮话题草稿路径:'current.json',记录要求:'完整规则'})}}},
  async (_,params) => params.additionalContext);
  const full = context => {
    assert.match(context['negus.profile'].value, /原偏好/u);
    assert.match(context['negus.topics'].value, /完整规则/u);
  };
  await resume(thread);
  full(await send());
  for (let i=0; i<2; i++) {
    await resume(thread);
    const warmed = await send();
    assert.equal(warmed['negus.profile'], undefined);
    assert.match(warmed['negus.topics'].value, /本轮使用上面的草稿路径/u);
  }
  const reloaded = {...thread, sessionId:'cold'};
  await resume(reloaded);
  full(await send());
  await resume(reloaded, {loaded:[false,true]});
  full(await send());
  await resume(reloaded, {loaded:[true,false]});
  full(await send());
  await resume(reloaded, {loaded:[true]});
  full(await send());
  await fs.appendFile(path.join(root, 'USER_PROFILE.md'), '\n- 重试前新增偏好');
  assert.deepEqual(await resume(reloaded, {retry:true}), [
    ['thread/resume', undefined], ['thread/read', undefined], ['thread/resume', thread.path],
  ]);
  const retried = await send();
  full(retried);
  assert.match(retried['negus.profile'].value, /^当前用户偏好.*\n- 原偏好\n- 重试前新增偏好/u);
  await context.send('thread/resume', {threadId:thread.id}, async (_, __, report) => {
    context.observe({method:'thread/closed', params:{threadId:thread.id}});
    report(true);
    return {thread:reloaded};
  });
  full(await send());
  await resume(reloaded, {params:{path:thread.path}});
  full(await send());
  await resume({...reloaded, sessionId:undefined});
  full(await send());
  await assert.rejects(context.send('thread/resume', {threadId:thread.id}, async () => {
    throw Error('resume response unavailable');
  }), /resume response unavailable/u);
  full(await send());
});
