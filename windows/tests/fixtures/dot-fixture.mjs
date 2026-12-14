import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import path from 'node:path';
import os from 'node:os';
import { createTaskKernel } from '../../server/tasks/task-kernel.mjs';
import { createRequestHandler } from '../../server/http/request-handler.mjs';
import { createRealtimeHub } from '../../server/http/realtime-hub.mjs';

export async function until(read) {
  for (let i = 0; i < 120; i++) {
    const value = await read();
    if (value) return value;
    await pause(15);
  }
  assert.fail('隔离数据没有到达预期状态');
}

// Together with task-fails-delivery this matches the 51 earlier alerts in FEAT-028.
const history = Array.from({ length: 50 }, (_, i) => ({
  id: 'past-' + i, title: '历史事项 ' + i, agentId: 'developer', kind: 'delegation',
  source: { projectId: 'work', roomId: 'fixture-room' }, updatedAt: '2026-10-26T00:00:00.000Z',
  state: i < 15 ? 'failed' : i < 36 ? 'interrupted' : 'completed',
  deliveryFailed: i < 2 || (i >= 15 && i < 21) || i >= 36,
  ...(i < 36 ? { error: '执行记录 ' + i } : { result: '历史成果 ' + i }),
}));

export async function dotFixture({ staticDir } = {}) {
  const root = await mkdtemp(path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'negus-dot-fixture-'));
  const stateFile = path.join(root, 'task-ledger.json');
  const token = 'fixture-browser-access';
  const realtime = createRealtimeHub();
  const controllers = new Map(), statuses = new Map(), starts = [], observed = [];
  const at = '2026-12-14T00:00:00.000Z';
  const nextRunAt = Date.now() + 86_400_000;
  const entries = [
    { projectId: 'dot-work', id: 'dot-work', kind: 'employee', employeeId: 'negus-assistant',
      name: 'Negus 助理', mainThreadId: 'dot-home', mainConversationId: 'dot-conversation',
      conversations: [{ threadId: 'dot-home', id: 'dot-home', role: 'main', main: true, conversationId: 'dot-conversation', title: 'Negus 助理' }] },
    { projectId: 'private', id: 'private', kind: 'personal', name: '私密项目',
      conversations: [{ threadId: 'private-origin', id: 'private-origin', title: '私密来源' }] },
    { projectId: 'work', id: 'work', kind: 'project', name: '验收项目',
      conversations: ['origin','task-running','task-fails-delivery','task-stops','task-finished','task-queued']
        .map(threadId => ({ threadId, id: threadId, title: threadId === 'origin' ? '原对话' : threadId })) },
  ];
  entries[0].conversations.push({
    threadId: 'hidden-task-thread', targetProjectId: 'private', role: 'task', title: '不可见的工作对话',
  });
  const directory = { list: async () => ({ projects: entries }) };
  const room = {
    id: 'fixture-room', name: '验收群', projectId: 'work',
  };
  const rooms = { list: () => [room], require: () => ({ info: () => room }) };
  const groupService = {
    tasks: () => [{ id: 'group-result', kind: 'delegation', agentId: 'developer', agentName: '技术研发',
      title: '群验收事项', source: { projectId: 'work', roomId: room.id }, state: 'completed', result: '群结果', updatedAt: at }, ...history],
    deliveries: () => history.filter(row => row.deliveryFailed).map(row => ({
      taskId: row.id, state: 'failed', error: '回传通道关闭',
    })),
  };
  const groups = new Map([[room.id, groupService]]);
  function setPhase(threadId, phase, active = true) {
    const status = { threadId, type: 'execution_status', turnId: 'turn-' + threadId, phase, active, updatedAt: new Date().toISOString(), activities: [] };
    statuses.set(threadId, status);
    realtime.broadcast(status);
  }
  const runtime = {
    async execute(task, control) {
      starts.push(task.id);
      const thread = task.threadId;
      const done = new Promise(resolve => {
        controllers.set(thread, resolve);
        control.signal.addEventListener('abort', () => resolve({ status: 'interrupted' }), { once: true });
      });
      setPhase(thread, 'working');
      await control.started({ threadId: thread, turnId: 'turn-' + thread });
      const result = await done;
      setPhase(thread, result.status, false);
      return result;
    },
    async observe(task, { signal }) {
      observed.push(task.id);
      if (task.kind === 'external') return { status: 'completed', text: '普通前台回复' };
      return signal.aborted ? { status: 'interrupted' } : { status: 'unknown', error: 'fixture observe' };
    },
  };
  const deliver = async ({ task }) => {
    if (task.threadId === 'task-fails-delivery') throw Error('原对话投递通道关闭');
    return { delivered: true };
  };
  const startKernel = () => createTaskKernel({ stateFile, runtime, deliver, broadcast: realtime.broadcast });
  let kernel = await startKernel();
  const service = {
    tasks: () => kernel.list(), deliveries: () => kernel.deliveries(), taskById: id => kernel.get(id),
    cancelTask: id => kernel.cancel(id), releaseHold: () => kernel.releaseHold(),
  };
  const add = (threadId, title, attrs = {}) => kernel.enqueue({
    kind: 'assistant', requestKey: threadId, title, threadId, conversationId: threadId, lane: threadId, agentId: 'developer', agentName: '技术研发',
    workProjectId: 'work', source: { kind: 'assistant', threadId: 'origin', projectId: 'work' }, ...attrs,
  });
  // A running parent on the original conversation is ordinary foreground
  // bookkeeping. The actual handoff is a separate ledger item.
  const ordinary = await add('ordinary', '普通前台记录', { kind: 'external', runtime: { threadId: 'ordinary', turnId: 'turn-ordinary' } });
  await until(() => kernel.get(ordinary.id).state === 'completed');
  const running = await add('task-running', '复核交付清单');
  const stops = await add('task-stops', '独立停止事项');
  const queued = await add('task-queued', '排队事项', { lane: running.lane });
  const delivers = await add('task-fails-delivery', '投递异常事项');
  const finished = await add('task-finished', '已完成事项');
  const hidden = await add('hidden-task-thread', '仅私有项目可见任务', {
    workProjectId: 'private', source: { kind: 'assistant', threadId: 'private-origin', projectId: 'private' },
  });
  await Promise.all([running, stops, delivers, finished, hidden].map(task => until(() => kernel.get(task.id).state === 'running')));
  const finish = (task, text) => controllers.get(task.threadId)({ status: 'completed', text });
  finish(delivers, '核验文件已完成');
  finish(finished, '报告已整理');
  finish(hidden, '私密结果只对本人可见');
  await until(() => kernel.deliveries().find(d => d.taskId === delivers.id)?.state === 'failed');
  await until(() => kernel.deliveries().find(d => d.taskId === finished.id)?.state === 'delivered');

  const makeHandler = () => createRequestHandler({
    token, project: 'Dot 验收', projectRoot: root, employeeProjectDirectory: directory,
    roomDirectory: rooms, multiAgentDirectory: groups, agentTasks: service, realtime,
    conversations: {}, execution: { getStatus: thread => statuses.get(thread) || { active: false } },
    readAutomations: async () => ({
      warnings: ['fixture warning with hidden path'], items: [
        { id: 'daily', threadId: 'origin', name: '每日清单', status: 'ACTIVE', nextRunAt },
        { id: 'private-plan', threadId: 'private-origin', name: '私有日程名称', status: 'ACTIVE' },
      ],
    }),
    serveStatic: async (url, response) => {
      if (!staticDir) { response.writeHead(404).end(); return; }
      const basename = url.pathname === '/' ? '/index.html' : url.pathname;
      const content = await readFile(path.join(staticDir, basename)).catch(() => null);
      const ext = path.extname(basename);
      const types = { '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html' };
      if (!content) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' }).end(content);
    },
  });
  const calls = [];
  let handler = makeHandler();
  const server = createServer((req, res) => {
    calls.push([req.method, new URL(req.url, 'http://localhost').pathname]);
    void handler(req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (url, body) => fetch(base + url, {
    headers: { cookie: 'codex_demo_token=' + token, 'content-type': 'application/json' },
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
  const json = async (route, body) => {
    const response = await request(route, body);
    const value = await response.json();
    assert.ok(response.ok, JSON.stringify(value));
    return value;
  };
  return {
    root, base, token, calls, at, entries, room, request, json, running, stops, queued, delivers, finished, hidden,
    setPhase, finish, starts, observed, service,
    runtimeServer: (...args) => handler.runtimeMcp(...args),
    localServer: () => handler.localServer(),
    restartReadModel() { handler.close(); handler = makeHandler(); },
    async restartKernel() { await kernel.close(); kernel = await startKernel(); },
    async close() {
      realtime.close(); handler.close();
      await kernel.close();
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
      await rm(root, { recursive: true, force: true });
    },
  };
}
