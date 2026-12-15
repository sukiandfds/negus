import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createGroupRoomStore } from '../server/group-chat/group-room-store.mjs';
import { createGroupRoutes } from '../server/group-chat/routes.mjs';
import { createDiscussionIntake } from '../server/group-chat/discussion-intake.mjs';
import { sendJson } from '../server/http/request-utils.mjs';

const employees = [
  { id: 'manager', name: '运营管理', responsibility: '推进项目' },
  { id: 'reviewer', name: '风控', aliases: ['审查', '审查 Agent'], responsibility: '核对风险' },
  { id: 'researcher', name: '产品分析', responsibility: '核对需求' },
];
const until = async check => {
  const deadline = Date.now() + 3000;
  while (!check()) {
    assert.ok(Date.now() < deadline, 'group intake did not settle');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
};
async function fixture(t, { select = false, failFirst = false, history = [] } = {}) {
  const stateRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-group-route-'));
  const stateFile = path.join(stateRoot, 'group.json');
  if (history.length) await fs.writeFile(stateFile, JSON.stringify({ messages: history }));
  const room = await createGroupRoomStore({ stateFile, roomId: 'group', project: 'negus', agentDefinitions: employees });
  const tasks = [], selections = [], interrupted = [], events = [];
  let attempts = 0;
  const inbox = await createDiscussionIntake({
    stateRoot, room, log: event => events.push(event),
    selectGroupAgent: select && (args => { selections.push(args); return select(args); }),
    kernel: { list: () => tasks, summaries: () => [], async enqueue(input) {
      attempts++;
      if (failFirst && attempts === 1) throw new Error('连接暂时不可用');
      const task = { ...input, id: 'job-' + attempts, state: 'queued' };
      tasks.push(task);
      return task;
    } },
  });
  const service = {
    receive: input => inbox.accept(input.message.authorId + ':' + input.requestId, input),
    interruptDiscussion: async () => {
      interrupted.push('group');
      return { status: 'interrupting', interruptedAgentIds: ['manager'], cancelledDiscussionCount: 1 };
    },
  };
  const route = createGroupRoutes({
    groupRoom: room, roomDirectory: { require: id => { assert.equal(id, 'group'); return room; } },
    multiAgentDirectory: new Map([['group', service], ['other', { interruptDiscussion: () => assert.fail('other room') }]]),
    media: { resolveMany: () => [] },
  });
  const server = http.createServer(async (request, response) => {
    try {
      if (!await route(request, response, new URL(request.url, 'http://127.0.0.1'))) sendJson(response, {}, 404);
    } catch (error) { sendJson(response, { error: error.message }, error.statusCode || 500); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await inbox.close();
    await room.close();
    await fs.rm(stateRoot, { recursive: true, force: true });
  });
  const api = (route, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/group/' + route,
    body === undefined ? undefined : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  return {
    room, tasks, selections, interrupted, events, api, attempts: () => attempts,
    idle: () => until(() => !inbox.hasPendingWork()),
    async send(body) {
      const response = await api('message', { memberId: 'member-1', clientMessageId: 'message-1', attachmentIds: [], ...body });
      assert.equal(response.status, 202);
      return response.json();
    },
  };
}

test('retries the same group message without enqueueing a second discussion', async t => {
  const f = await fixture(t);
  const body = { text: '请分析当前问题', agentIds: ['manager'] };
  const first = await f.send(body);
  await f.idle();
  const retried = await f.send(body);
  await f.idle();
  assert.equal(retried.message.id, first.message.id);
  assert.equal(retried.execution.jobId, f.tasks[0].id);
  assert.equal(f.room.snapshot().messages.length, 1);
  assert.equal(f.attempts(), 1);
});

test('retries a message after a dispatch failure instead of deduplicating it forever', async t => {
  const f = await fixture(t, { failFirst: true });
  const body = { text: '请分析当前问题', agentIds: ['manager'] };
  const first = await f.send(body);
  await until(() => f.room.snapshot().messages.some(message => message.failure && message.replyTo?.id === first.message.id));
  await f.idle();
  const retry = await f.send(body);
  await f.idle();
  assert.equal(retry.message.id, first.message.id);
  assert.equal(f.attempts(), 2);
  assert.equal(f.tasks.length, 1);
  assert.deepEqual(f.room.snapshot().messages.filter(message => message.type === 'human').map(message => message.id), [first.message.id]);
});

test('broadcast wording uses model-selected employees and never dispatches everyone by keyword', async t => {
  const text = '现在 negus 有问题。我需要你们协作，快速修复。先每个人都出来打招呼';
  const f = await fixture(t, { select: () => ['reviewer'] });
  await f.send({ text });
  await f.idle();
  assert.equal(f.selections.length, 1);
  assert.equal(f.selections[0].text, text);
  assert.deepEqual(f.selections[0].members.map(member => member.id).sort(), employees.map(member => member.id).sort());
  assert.deepEqual(f.tasks.map(task => task.agentId), ['reviewer']);
});

test('replying to an employee message keeps the follow-up with that employee', async t => {
  const f = await fixture(t, { select: () => assert.fail('explicit reply should not select another employee') });
  const message = await f.room.addMessage({ type: 'agent', authorId: 'researcher', agentId: 'researcher', text: '初步结论' });
  await f.send({ text: '请补充依据', replyTo: { id: message.id } });
  await f.idle();
  assert.deepEqual(f.tasks.map(task => [task.agentId, task.source.routing.reason]), [['researcher', 'reply']]);
});

test('an explicit Agent mention is not replaced by the web-output shortcut', async t => {
  const f = await fixture(t, { select: () => assert.fail('explicit mention should not select another employee') });
  const text = '@审查 Agent 请生成一个网页并指出风险';
  await f.send({ text, agentIds: ['manager'] });
  await f.idle();
  assert.deepEqual(f.tasks.map(task => [task.agentId, task.instructions, task.source.routing.explicit]), [['reviewer', text, true]]);
});

test('ordinary file-creation wording goes through the normal selector without an output shortcut', async t => {
  const text = '在单人聊天页面点击创建对话';
  const f = await fixture(t, { select: () => ['researcher'] });
  await f.send({ text });
  await f.idle();
  assert.deepEqual(f.selections.map(selection => selection.text), [text]);
  assert.deepEqual(f.tasks.map(task => [task.agentId, task.instructions, task.source.routing.reason]), [['researcher', text, 'selected']]);
});

test('interrupts only the selected group room', async t => {
  const f = await fixture(t);
  const response = await f.api('interrupt', { roomId: 'group' });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).status, 'interrupting');
  assert.deepEqual(f.interrupted, ['group']);
});

test('a historical Agent alias routes to the registered employee', async t => {
  const f = await fixture(t, { select: () => assert.fail('alias should bypass the selector') });
  await f.send({ text: '@审查 请检查', agentIds: ['manager'] });
  await f.idle();
  assert.deepEqual(f.tasks.map(task => task.agentId), ['reviewer']);
});

test('reads a date page without running a discussion', async t => {
  const f = await fixture(t, { history: [
    { id: 'm1', sequence: 1, createdAt: '2026-08-10T01:00:00.000Z', authorId: 'member-1', authorName: 'Hans', text: 'old' },
    { id: 'm2', sequence: 2, createdAt: '2026-08-11T01:00:00.000Z', authorId: 'member-1', authorName: 'Hans', text: 'selected' },
  ] });
  const response = await f.api('messages?date=2026-08-11');
  const page = await response.json();
  assert.equal(response.status, 200);
  assert.equal(page.found, true);
  assert.deepEqual(page.messages.map(message => message.text), ['selected']);
  assert.equal(f.attempts(), 0);
});
