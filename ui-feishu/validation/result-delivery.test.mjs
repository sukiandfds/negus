import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTaskKernel } from '../../windows/server/tasks/task-kernel.mjs';
import { extendEmployeeTasks } from '../../windows/server/tasks/employee-task-extension.mjs';
import { createFollowUpQueueService } from '../../windows/server/follow-up-queue/follow-up-queue-service.mjs';

const until = async check => {
  const end = Date.now() + 1500;
  while (!check()) { if (Date.now() > end) assert.fail('condition timed out'); await new Promise(resolve => setTimeout(resolve, 5)); }
};
async function fixture(t, initialPhase = 'completed', failSend = false, parentState, interruptionReason, sample = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-result-delivery-'));
  const task = { id: 'child', kind: 'delegation', agentId: 'b', conversationId: 'child-conversation',
    title: '调研', state: 'completed', result: '调研结果', runtime: { threadId: 'child-thread', turnId: 'child-turn' },
    source: { threadId: 'main', agentId: 'a', conversationId: 'direct-a' }, suppressContinuation: true };
  const tasks = [task];
  if (parentState) { task.parentTaskId = 'parent'; tasks.push({ id: 'parent', kind: 'external', state: parentState, runtime: { threadId: 'main', turnId: 'main-turn' }, ...sample.parent }); }
  await fs.writeFile(path.join(root, 'tasks.json'), JSON.stringify({ version: 1, tasks, deliveries: [{ id: 'result:child', taskId: 'child', state: 'pending', attempts: 0, ...sample.delivery }] }));
  const f = { phase: initialPhase, interruptionReason, failSend, sent: [], turns: [] };
  const execution = { getStatus: () => ({ active: f.phase === 'working', phase: f.phase, turnId: 'main-turn', interruptionReason: f.interruptionReason }) };
  const queue = createFollowUpQueueService({ stateFile: path.join(root, 'queue.json'), execution,
    conversations: { sendMessage: async (_threadId, text) => { f.sent.push(text); if (f.failSend) throw Error('供应商不可用');
      f.turns.push({ id: `notification-${f.sent.length}`, items: [{ type: 'userMessage', content: [{ type: 'inputText', text }] }] }); } },
    media: { resolveMany: () => [] }, publishThreadEvent: () => {},
  });
  const employees = [{ id: 'a', name: '助手', mainThreadId: 'main' }, { id: 'b', name: '研究员' }];
  const original = { ownsThread: () => false, list: () => [], directoryEntries: () => [], runtimeOptions: () => null, hasPendingWork: () => false, close: async () => {} };
  const extension = await extendEmployeeTasks(original, { stateRoot: root,
    registry: { list: () => employees, require: id => employees.find(employee => employee.id === id) },
    appServerClient: { request: async method => { assert.equal(method, 'thread/read'); return { thread: { turns: f.turns } }; } },
    bindings: { bindRuntime: async () => {}, findByRuntimeSession: () => null }, execution, queue,
  });
  t.after(async () => { await extension.close(); await queue.close(); await fs.rm(root, { recursive: true, force: true }); });
  return Object.assign(f, { root, extension, queue, delivery: () => extension.deliveries()[0] });
}

test('retry result retries the failed underlying queue and acknowledges native history', async t => {
  const f = await fixture(t, 'completed', true);
  await until(() => f.delivery().state === 'failed');
  assert.equal(f.sent.length, 1);
  const queueId = f.queue.list('main')[0].id;
  f.failSend = false;
  await f.extension.retryDelivery('result:child');
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 2);
  assert.equal(f.queue.list('main').length, 0);
  assert.equal(f.delivery().receipt.queueId, queueId);
  await f.extension.retryDelivery('result:child');
  assert.equal(f.sent.length, 2, 'retrying an acknowledged result must not resend');
});

for (const phase of ['interrupted', 'failed', 'systemError']) test(`source ${phase} exposes undelivered result and only explicit retry resumes delivery`, async t => {
  const f = await fixture(t, phase);
  await until(() => f.delivery().state === 'failed');
  assert.equal(f.sent.length, 0);
  assert.equal(f.queue.list('main').length, 0);
  await f.extension.retryDelivery('result:child');
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
});

test('source stopping while result waits also exposes retry instead of hanging', async t => {
  const f = await fixture(t, 'working');
  await until(() => f.queue.list('main').length === 1);
  f.phase = 'interrupted';
  await until(() => f.delivery().state === 'failed');
  assert.equal(f.sent.length, 0);
});

test('result waits for the current reply, then wakes the idle assistant exactly once', async t => {
  const f = await fixture(t, 'working');
  await until(() => f.queue.list('main').length === 1);
  assert.equal(f.sent.length, 0);
  f.phase = 'idle';
  await f.queue.handleTurnTerminal({ threadId: 'main', status: 'completed' });
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
  assert.match(f.sent[0], /调研结果/);
  assert.match(f.sent[0], /对照用户原始要求和验收证据核验/);
  assert.match(f.sent[0], /达到要求后简洁汇报实际结果/);
  assert.match(f.sent[0], /证据缺失、矛盾时，在原要求内继续处理或只补派缺项/);
  assert.match(f.sent[0], /不重复执行已验证工作/);
  assert.match(f.sent[0], /仅需用户决策时询问用户/);
  await f.queue.handleTurnTerminal({ threadId: 'main', status: 'completed' });
  assert.equal(f.sent.length, 1);
});

test('retry confirms an ambiguously delivered result without sending it twice', async t => {
  const f = await fixture(t, 'completed', true);
  await until(() => f.delivery().state === 'failed');
  f.turns.push({ id: 'already-accepted', items: [{ type: 'userMessage', content: [{ type: 'inputText', text: f.sent[0] }] }] });
  f.failSend = false;
  await f.extension.retryDelivery('result:child');
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
  assert.equal(f.delivery().receipt.acknowledged, true);
});

test('persisted stopped source remains blocked even when its visible status has reset to idle', async t => {
  const f = await fixture(t, 'idle', false, 'interrupted');
  await until(() => f.delivery().state === 'failed');
  assert.equal(f.sent.length, 0);
  await f.extension.retryDelivery('result:child');
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
});

 test('service restart interruption delivers the child result once without rerunning the task', async t => {
  const f = await fixture(t, 'interrupted', false, 'interrupted', 'serviceRestart');
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
  await f.extension.retryDelivery('result:child');
  assert.equal(f.sent.length, 1);
});

test('shutdown preserves an unacknowledged result for delivery after restart', async t => {
  const f = await fixture(t, 'working');
  await until(() => f.queue.list('main').length === 1);
  await f.extension.close();
  const saved = JSON.parse(await fs.readFile(path.join(f.root, 'tasks.json'), 'utf8'));
  assert.ok(['pending', 'delivering'].includes(saved.deliveries[0].state));
  assert.equal(f.sent.length, 0);
  let delivered = 0;
  const recovered = await createTaskKernel({ stateFile: path.join(f.root, 'tasks.json'), runtime: {},
    deliver: async () => { delivered++; return { acknowledged: true }; } });
  await until(() => recovered.deliveries()[0].state === 'delivered');
  assert.equal(delivered, 1);
  await recovered.close();
});

// The production sample has an already completed child and a failed receipt,
// while the parent was interrupted by restart and the visible thread is completed.
for (const cancelRequested of [false, true]) test(`restart sample with cancelRequested=${cancelRequested}`, async t => {
  const f = await fixture(t, 'completed', false, 'interrupted', undefined, {
    parent: { cancelRequested, error: '重启后原执行会话未加载，任务未自动重复启动' },
    delivery: { state: 'failed', attempts: 1, error: '来源对话已停止或暂停，结果尚未送达；可点击重新发送结果' },
  });
  if (cancelRequested) {
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(f.delivery().state, 'failed');
    assert.equal(f.sent.length, 0);
    return;
  }
  await until(() => f.delivery().state === 'delivered');
  assert.equal(f.sent.length, 1);
  assert.equal(f.turns.length, 1);
  assert.equal(f.extension.tasks().find(task => task.id === 'child').state, 'completed');
  assert.equal(JSON.parse(await fs.readFile(path.join(f.root, 'tasks.json'), 'utf8')).tasks.length, 2);
  await f.extension.retryDelivery('result:child');
  assert.equal(f.sent.length, 1);
  await f.extension.close();
  let replays = 0;
  const reopened = await createTaskKernel({ stateFile: path.join(f.root, 'tasks.json'), runtime: { execute: async () => { replays++; }, observe: async () => { replays++; } }, deliver: async () => { replays++; }, recoverDelivery: () => true });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(reopened.deliveries()[0].state, 'delivered');
  assert.equal(replays, 0);
  await reopened.close();
});

test('explicit source stop is retained across a service restart', async t => {
  const f = await fixture(t, 'interrupted', false, 'interrupted', 'serviceRestart', {
    parent: { cancelRequested: true, error: '重启后原执行会话未加载，任务未自动重复启动' },
  });
  await until(() => f.delivery().state === 'failed');
  assert.equal(f.sent.length, 0);
  assert.equal(f.queue.list('main').length, 0);
});
