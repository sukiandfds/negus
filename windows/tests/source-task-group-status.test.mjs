import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGroupCoordination } from '../server/group-chat/coordination.mjs';
import { createGroupRoomStore } from '../server/group-chat/group-room-store.mjs';
import { createGroupTaskService } from '../server/group-chat/group-task-service.mjs';
import { createGroupRoutes } from '../server/group-chat/routes.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';
import { createTaskRoutes } from '../server/tasks/task-routes.mjs';
import { until } from './fixtures/dot-fixture.mjs';

async function groupFixture(t, assignments = [], { recoverChild = false, targetProject = 'fixture' } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'negus-source-task-group-'));
  const previousRoot = process.env.NEGUS_INSTALL_ROOT;
  process.env.NEGUS_INSTALL_ROOT = root;
  const profile = (id, name) => ({ id, name, modelProviderId: 'fixture', model: 'test' });
  const agents = [profile('owner', '负责人'), profile('dev', '研发'), profile('qa', '风控')];
  const outsider = profile('outside', '群外员工');
  const roomEvents = [], taskEvents = [], audit = [];
  const room = await createGroupRoomStore({ stateFile: path.join(root, 'room.json'), roomId: 'room',
    project: '隔离群', projectId: 'fixture', agentDefinitions: agents, broadcast: e => roomEvents.push(structuredClone(e)) });
  const request = await room.addMessage({ authorId: 'fixture-user', authorName: '用户', text: '按分工核对配置' });
  await room.updateAgent('owner', { threadId: 'origin' });
  const origin = { id: 'original-work', createdAt: new Date().toISOString(), agentId: 'owner', state: 'running',
    runtime: { threadId: 'origin', turnId: 'original-turn' }, kind: 'discussion', title: request.text,
    conversationId: 'room', lane: 'room:owner', source: { roomId: 'room', messageId: request.id,
      ...(assignments.length && { coordination: { receptionId: 'owner', assignments } }) } };
  await mkdir(path.join(root, 'runtime'));
  await writeFile(path.join(root, 'runtime', 'model-routing.json'), JSON.stringify({ version: 1, channels: [{ name: 'fixture' }] }));
  await writeFile(path.join(root, 'runtime', 'model-defaults.json'), JSON.stringify({ providerId: 'fixture', model: 'test' }));
  const threads = new Map([['origin', { id: 'origin', turns: [{ id: 'original-turn', status: 'inProgress', items: [] }] }]]);
  const recovery = recoverChild && Promise.withResolvers();
  const recoveredTask = recoverChild && { ...origin, id: 'original-child', kind: 'delegation', agentId: 'dev',
    lane: 'room:dev', parentTaskId: origin.id, publication: { role: 'internal' }, suppressContinuation: true,
    runtime: { threadId: 'original-dev-thread', turnId: 'original-dev-turn' } };
  if (recoveredTask) {
    threads.set(recoveredTask.runtime.threadId, { id: recoveredTask.runtime.threadId,
      turns: [{ id: recoveredTask.runtime.turnId, status: 'inProgress', items: [] }] });
    await room.addMessage({ type: 'agent', authorId: 'owner', authorName: '负责人', workId: origin.id,
      itemId: 'public-status', phase: 'commentary', replyTo: { id: request.id }, text: '等待核对：研发。' });
  }
  await writeFile(path.join(root, 'tasks.json'), JSON.stringify({ version: 1,
    tasks: recoveredTask ? [origin, recoveredTask] : [origin], deliveries: [] }));
  const listeners = new Set(), gates = new Map();
  const emit = (method, threadId, turn) => {
    for (const listener of listeners) listener({ method, params: { threadId, turn: structuredClone(turn) } });
  };
  const finish = (task, text, error) => {
    const thread = threads.get(task.runtime.threadId);
    const turn = thread.turns.at(-1);
    turn.status = error ? 'failed' : 'completed';
    if (error) turn.error = { message: error };
    turn.items = [{ type: 'agentMessage', text }];
    emit('turn/completed', thread.id, turn);
    emit('turn/completed', thread.id, turn);
  };
  const native = {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async request(method, params) {
      if (method === 'thread/start') {
        const thread = { id: 'child-' + threads.size, turns: [] };
        threads.set(thread.id, thread);
        return { thread };
      }
      const thread = threads.get(params.threadId);
      if (method === 'thread/read' && recoveredTask && params.threadId === recoveredTask.runtime.threadId) await recovery.promise;
      if (method === 'turn/interrupt') {
        const turn = thread.turns.find(row => row.id === params.turnId);
        turn.status = 'interrupted';
        emit('turn/completed', thread.id, turn);
        return {};
      }
      if (['thread/read', 'thread/resume'].includes(method)) return { thread };
      if (['thread/unsubscribe', 'thread/name/set'].includes(method)) return {};
      if (method === 'turn/start') {
        const gate = Promise.withResolvers();
        gates.set(thread.id, gate);
        const error = await gate.promise;
        gates.delete(thread.id);
        if (error) throw error;
        const turn = { id: thread.id + '-' + thread.turns.length, status: 'inProgress', items: [] };
        thread.turns.push(turn);
        emit('turn/started', thread.id, turn);
        return { turn };
      }
      throw Error(method);
    },
  };
  let service, targetService, routes;
  const runtime = await listenRuntimeMcp((...args) => routes.runtimeServer(...args));
  t.after(async () => {
    recovery?.resolve?.();
    for (const gate of gates.values()) gate.resolve();
    await service?.close();
    await targetService?.close();
    await runtime.close();
    await room.close();
    if (previousRoot === undefined) delete process.env.NEGUS_INSTALL_ROOT;
    else process.env.NEGUS_INSTALL_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  });
  const authorization = Promise.withResolvers();
  const byTask = new Map();
  const target = await createGroupRoomStore({ stateFile: path.join(root, 'target.json'), roomId: 'target',
    project: '隔离群', projectId: targetProject, agentDefinitions: [] });
  t.after(() => target.close());
  const locate = id => ({ room, target })[id];
  const roomDirectory = { get: locate, require: locate, list: () => [room.info(), target.info()] };
  const multiAgentDirectory = new Map();
  const taskProviders = new Map();
  const agentTasks = {
    registerTaskProvider: (id, ledger) => taskProviders.set(id, ledger),
    taskTarget: id => {
      for (const ledger of taskProviders.values()) {
        const task = ledger.taskById(id);
        if (task) return { task, ledger };
      }
    },
  };
  const entries = new Map();
  const queue = { list: id => [...entries.values()].filter(row => row.threadId === id),
    enqueue: async row => { const saved = { ...row, id: row.submissionId }; entries.set(saved.id, saved); return saved; },
    release: async (_, id) => { const row = entries.get(id); row.held = false; row.state = 'pending'; return row; },
  };
  const taskWeb = createTaskRoutes({ roomDirectory, multiAgentDirectory });
  const readWebTasks = async (roomId = 'room') => {
    let data;
    await taskWeb({ method: 'GET' }, { writeHead() {}, end(body) { data = JSON.parse(body); } },
      new URL('http://localhost/api/tasks?roomId=' + roomId));
    return data.tasks;
  };
  const web = createGroupRoutes({ groupRoom: room, roomDirectory, multiAgentDirectory });
  routes = externalRoutes({ projectRoot: root, roomDirectory, multiAgentDirectory, conversations: {}, events: { append: async (_, e) => audit.push(e) },
    directory: { list: async () => ({ projects: [...new Set(['fixture', targetProject])].map(projectId => ({ projectId, root, conversations: [] })) }) } });
  const modelProviders = { providers: () => [{ id: 'fixture', defaultModel: 'test', models: [{ model: 'test' }] }],
    isProviderConfigured: async () => true, resolveRoute: value => value, getClient: async () => native };
  service = await createGroupTaskService({ stateRoot: root, room, projectRoot: root, projectFor: () => root,
    employeeProfiles: () => [...agents, outsider],
    queue, agentTasks, execution: { getStatus: () => ({ active: false }) }, registerSession: async () => {}, selectGroupAgent: false,
    modelProviders,
    runtimeMcp: { ...runtime, config(key, ...args) {
      const value = runtime.config(key, ...args);
      byTask.set(key.split(':').at(-1), value['mcp_servers.negus']);
      if (key.endsWith(':' + origin.id)) authorization.resolve(value['mcp_servers.negus']);
      return value;
    } }, broadcast: e => taskEvents.push(e) });
  multiAgentDirectory.set('room', service);
  async function prepareTargetTask() {
    const targetRoot = path.join(root, 'target-tasks');
    await mkdir(targetRoot);
    const task = { ...origin, id: 'target-task', agentId: 'dev', conversationId: 'handoff-target',
      kind: 'delegation', background: true, state: 'completed', result: '原工作', lane: 'target:handoff-target:dev',
      source: { roomId: 'target', projectId: 'fixture' }, runtime: { threadId: 'target-thread', turnId: 'old-turn' } };
    await writeFile(path.join(targetRoot, 'tasks.json'), JSON.stringify({ version: 1, tasks: [task], deliveries: [] }));
    const thread = { id: 'target-thread', turns: [] };
    threads.set(thread.id, thread);
    targetService = await createGroupTaskService({ stateRoot: targetRoot, room: target, projectRoot: root,
      employeeProfiles: () => [...agents, outsider], appServerClient: native, modelProviders, agentTasks, queue, registerSession: async () => {} });
    multiAgentDirectory.set('target', targetService);
    return { task, async finish(submissionId) {
      const turn = { id: 'new-turn', status: 'completed', items: [
        { type: 'userMessage', clientUserMessageId: submissionId, content: [{ type: 'text', text: '补充要求' }] },
        { type: 'agentMessage', text: '追加完成' }] };
      entries.delete(submissionId);
      thread.turns.push(turn);
      await targetService.onProtocolMessage({ method: 'turn/completed', params: { threadId: thread.id, turn } });
      const item = await until(() => targetService.tasks().find(row => row.kind === 'followup' && ['completed', 'needs-reconciliation', 'failed'].includes(row.state)));
      assert.equal(item.state, 'completed', item.error);
      return item;
    } };
  }
  const cfg = await authorization.promise;
  const callMcp = async (config, name, args, expectedError = false) => {
    const reply = await fetch(config.url, { method: 'POST', headers: { ...config.http_headers,
      accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const data = await reply.json();
    assert.ok(data.result, JSON.stringify(data));
    assert.equal(Boolean(data.result.isError), expectedError, JSON.stringify(data));
    return JSON.parse(data.result.content[0].text);
  };
  const call = (args, expectedError) => callMcp(cfg, 'source_task', args, expectedError);
  const publishNotice = args => callMcp(cfg, 'publish_group_notice', args);
  const readCfg = runtime.config('fixture-room-reader', () => ({ actor: '隔离读者', projects: ['fixture'] }))['mcp_servers.negus'];
  const mcpHistory = () => callMcp(readCfg, 'room_messages', { project: 'fixture', room: 'room' });
  const webSnapshot = async (roomId = 'room') => {
    let body;
    await web({ method: 'GET' }, { writeHead() {}, end(data) { body = JSON.parse(data); } },
      new URL('http://localhost/api/group/snapshot?roomId=' + roomId));
    return body;
  };
  const startGate = async find => {
    const task = await until(() => service.tasks().find(row => find(row) && gates.has(row.runtime.threadId) && row.state === 'starting'));
    return { task, release: error => gates.get(task.runtime.threadId).resolve(error) };
  };
  const status = () => room.snapshot().messages.find(row => row.workId === origin.id && row.itemId === 'public-status');
  const delivered = id => until(() => service.deliveries().find(row => row.taskId === id && row.state === 'delivered'));
  return { service, room, target, origin, request, readWebTasks, prepareTargetTask,
    callAs: (id, args) => callMcp(byTask.get(id), 'source_task', args),
    action: (name, args) => { const wire = toolCall(name, { project: 'fixture', ...args });
      return callMcp(readCfg, wire.name, wire.arguments); }, roomEvents, taskEvents, audit, call, startGate, status, finish, delivered,
    mcpHistory, webSnapshot, publishNotice, recoveredTask, confirmRecovery: () => recovery.resolve() };
}

test('real source_task accepts the plan parameters and updates one group reply through two starts and final delivery', { timeout: 24000 }, async t => {
  const assignments = [{ agentId: 'dev', agentName: '研发', focus: '实现', requestId: 'assign-dev', title: '处理研发项', instructions: '核对实现' },
    { agentId: 'qa', agentName: '风控', focus: '验收', requestId: 'assign-qa', title: '处理风控项', instructions: '核对验收' }];
  const f = await groupFixture(t, assignments);
  const { coordinationInstructions } = createGroupCoordination({ room: f.room });
  const prompt = coordinationInstructions(f.origin);
  const parameters = JSON.parse(prompt.slice(prompt.indexOf('['), prompt.lastIndexOf(']') + 1));
  const sending = parameters.map(args => f.call(args));
  const [dev, qa] = await Promise.all(assignments.map(({ agentId }) => f.startGate(row => row.agentId === agentId)));
  const first = await until(f.status);
  assert.match(first.text, /排队等待：/);
  assert.doesNotMatch(first.text, /正在执行/);

  dev.release();
  await until(() => /排队等待：风控。正在执行：研发。/.test(f.status()?.text));
  const receipts = await Promise.all(sending);
  assert.ok(receipts.every(row => row.source.actor.id === 'owner'));
  assert.equal(receipts.find(row => row.id === dev.task.id).startup.confirmed, true);
  const delayed = receipts.find(row => row.id === qa.task.id);
  assert.equal(delayed.startup.confirmed, false);
  assert.equal(delayed.startup.state, 'starting');
  assert.deepEqual(receipts.map(row => row.id).sort(), [dev.task.id, qa.task.id].sort());
  assert.equal(f.service.taskById(f.origin.id).state, 'running');
  assert.match(f.status().text, /排队等待：风控。正在执行：研发。/);
  qa.release();
  await until(() => /正在执行：(?:研发、风控|风控、研发)。/.test(f.status()?.text));
  assert.equal(f.status().id, first.id);

  f.finish(f.origin, '原派工回合结束');
  await f.delivered(f.origin.id);
  const question = await f.service.receive({ requestId: 'front-question', agentIds: ['owner'],
    message: { authorId: 'fixture-user', authorName: '用户', type: 'human', text: '前台继续沟通：配置可以怎么看？' } });
  const front = await f.startGate(row => row.source?.messageId !== f.request.id && row.agentId === 'owner');
  front.release();
  await until(() => f.service.taskById(front.task.id).state === 'running');
  f.finish(front.task, '前台答复：从设置查看配置');
  await f.delivered(front.task.id);
  assert.ok(f.room.snapshot().messages.some(row => row.text === '前台答复：从设置查看配置' && row.authorId === 'owner'));
  assert.ok(question.message);
  assert.ok(receipts.every(row => f.service.taskById(row.id).state === 'running'));

  f.finish(f.service.taskById(dev.task.id), '研发结果');
  await f.delivered(dev.task.id);
  await until(() => /正在执行：风控。已完成：研发。/.test(f.status()?.text));
  f.finish(f.service.taskById(qa.task.id), '风控结果');
  const persisted = await Promise.all(receipts.map(row => f.delivered(row.id)));
  assert.ok(persisted.every(entry => entry.attempts === 1 && entry.receipt.parentTaskId === f.origin.id));
  const final = await f.startGate(row => row.publication?.role === 'owner-final');
  assert.ok(final.task.instructions.includes('研发结果') && final.task.instructions.includes('风控结果'));
  final.release();
  await until(() => f.service.taskById(final.task.id).state === 'running');
  f.finish(final.task, '负责人交付：两项配置已核对');
  await f.delivered(final.task.id);
  const rows = f.room.snapshot().messages.filter(row => row.workId === f.origin.id);
  assert.deepEqual(rows.map(row => [row.id, row.authorId, row.text]), [[first.id, 'owner', '负责人交付：两项配置已核对']]);
  assert.equal(rows[0].replyTo.id, f.request.id);
  assert.equal(f.roomEvents.filter(e => e.message?.text === rows[0].text).length, 1);
  assert.equal(f.service.tasks().filter(row => row.kind === 'delegation').length, 2);
  const audited = f.audit.filter(e => e.tool === 'delegate_task' && e.actor === '负责人' && e.objectId);
  assert.deepEqual(audited.map(e => [e.state, e.objectId]).sort(), [['running', dev.task.id], ['starting', qa.task.id]]);
});

test('real source_task background dispatch stays queued if startup fails and never publishes a successful final', { timeout: 10000 }, async t => {
  const f = await groupFixture(t);
  const sending = f.call({ action: 'create_background_task', requestId: 'start-fail', title: '检查配置', instructions: '核对' }, true);
  const { task, release } = await f.startGate(row => row.background);
  const first = await until(f.status);
  assert.match(first.text, /排队等待：负责人/);
  assert.doesNotMatch(first.text, /正在执行/);
  release(Error('401 authentication failed'));
  const receipt = await sending;
  assert.equal(receipt.startup.confirmed, false);
  assert.equal(receipt.startup.state, 'failed');
  await f.delivered(task.id);
  const failed = await until(() => f.status()?.failure && f.status());
  assert.equal(failed.text, '负责人启动失败。请查看任务详情，处理后重试。');
  assert.match(f.service.taskById(task.id).error, /authentication failed/);
  for (const read of [f.webSnapshot, f.mcpHistory]) {
    const result = await read();
    assert.equal(result.messages.find(row => row.id === first.id).text, failed.text);
    assert.doesNotMatch(JSON.stringify(result), /authentication failed/);
  }
  assert.equal(failed.id, first.id);
  assert.ok(!f.taskEvents.some(e => e.event === 'task_started' && e.taskId === task.id));
  f.finish(f.origin, '前台已结束');
  await f.delivered(f.origin.id);
  assert.equal(f.status().text, failed.text);
  assert.ok(!f.service.tasks().some(row => row.publication?.role === 'owner-final'));
});

test('a failed direct group reply exposes execution stage and next step on both public reads', { timeout: 10000 }, async t => {
  const f = await groupFixture(t);
  const question = await f.service.receive({ requestId: 'execution-error', agentIds: ['dev'],
    message: { authorId: 'fixture-user', authorName: '用户', type: 'human', text: '请检查运行结果' } });
  const front = await f.startGate(row => row.source?.messageId === question.message.id);
  front.release();
  await until(() => f.service.taskById(front.task.id).state === 'running');
  f.finish(front.task, 'authentication failed partial output', 'authentication failed after start');
  await f.delivered(front.task.id);
  assert.match(f.service.taskById(front.task.id).error, /authentication failed after start/);
  for (const read of [f.webSnapshot, f.mcpHistory]) {
    const result = await read();
    assert.equal(result.messages.find(row => row.workId === front.task.id).text, '研发执行失败。请查看任务详情，处理后重试。');
    assert.doesNotMatch(JSON.stringify(result), /authentication failed/);
  }
});

test('risk notice stays in the original public status through recovery and final delivery', { timeout: 10000 }, async t => {
  const f = await groupFixture(t, [], { recoverChild: true });
  const task = f.recoveredTask, statusId = f.status().id;
  const before = await f.call({ action: 'list_tasks' });
  assert.equal(before.tasks.find(row => row.id === task.id).state, 'recovering');
  assert.match((await f.mcpHistory()).messages.find(row => row.id === statusId).text, /等待核对：研发/);
  const risk = '风险：配置差异尚待人工复核。';
  const runningText = `${risk}\n\n正在执行：研发。`;
  const finalText = `${risk}\n\n负责人确认：原任务结果已核对`;
  const updates = () => f.roomEvents
    .filter(e => e.type === 'group_message_updated' && e.message?.id === statusId)
    .map(e => e.message.text);
  const checkPublicStatus = async text => {
    for (const read of [f.webSnapshot, f.mcpHistory]) {
      const rows = (await read()).messages.filter(row => row.workId === f.origin.id);
      assert.deepEqual(rows.map(row => [row.id, row.text, row.replyTo.id]), [[statusId, text, f.request.id]]);
    }
  };
  const notice = await f.publishNotice({ requestId: 'recovery-risk', kind: 'risk', text: risk });
  assert.equal(notice.messageId, statusId);
  assert.equal(notice.published, true);
  assert.deepEqual(updates(), [risk]);
  await checkPublicStatus(risk);
  f.confirmRecovery();
  await until(() => updates().includes(runningText));
  assert.deepEqual(updates(), [risk, runningText]);
  await checkPublicStatus(runningText);
  const running = (await f.call({ action: 'list_tasks' })).tasks.find(row => row.id === task.id);
  assert.equal(running.state, 'running');
  assert.equal(running.runtime.turnId, task.runtime.turnId);
  assert.deepEqual(f.taskEvents.filter(e => e.taskId === task.id).map(e => e.event), ['task_resumed']);
  f.finish(f.origin, '前台已结束');
  f.finish(task, '恢复任务的结果');
  assert.equal((await f.delivered(task.id)).attempts, 1);
  const final = await f.startGate(row => row.publication?.role === 'owner-final');
  assert.match(final.task.instructions, /恢复任务的结果/);
  final.release();
  await until(() => f.service.taskById(final.task.id).state === 'running');
  await until(() => updates().includes(`${risk}\n\n负责人正在核对最终交付。`));
  f.finish(final.task, '负责人确认：原任务结果已核对');
  await f.delivered(final.task.id);
  await checkPublicStatus(finalText);
  assert.equal(updates().at(-1), finalText);
  assert.equal(updates().filter(text => text === finalText).length, 1);
  for (const text of updates()) assert.equal(text.split(risk).length, 2);
});

test('an ordinary conversation lists the same employees it can actually delegate to via source_task', { timeout: 10000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'negus-source-task-ordinary-'));
  const previousRoot = process.env.NEGUS_INSTALL_ROOT;
  process.env.NEGUS_INSTALL_ROOT = root;
  await mkdir(path.join(root, 'runtime'));
  await writeFile(path.join(root, 'runtime', 'model-routing.json'), JSON.stringify({ version: 1, channels: [{ name: 'fixture' }] }));
  await writeFile(path.join(root, 'runtime', 'model-defaults.json'), JSON.stringify({ providerId: 'fixture', model: 'test' }));
  const id = 'ordinary-thread', worker = { id: 'dev', name: '研发', responsibility: '核对配置', projectRoot: root };
  const project = { projectId: 'fixture', root, conversations: [{ threadId: id }] };
  const notices = [], originalTurns = [{ id: 'original-turn', status: 'inProgress', items: [] }];
  const native = { subscribe: () => () => {}, async request(method, params) {
    if (method === 'thread/read') return { thread: { id: params.threadId, turns: params.threadId === id ? originalTurns : [] } };
    if (method === 'thread/name/set') return {};
    if (method === 'thread/start') return { thread: { id: 'worker-thread' } };
    if (method === 'turn/start') return { turn: { id: 'worker-turn', status: 'completed', items: [{ type: 'agentMessage', text: '核对完成' }] } };
    throw Error(method);
  } };
  let tasks, routes;
  const runtime = await listenRuntimeMcp((...args) => routes.runtimeServer(...args));
  t.after(async () => {
    await tasks?.close();
    await runtime.close();
    if (previousRoot === undefined) delete process.env.NEGUS_INSTALL_ROOT;
    else process.env.NEGUS_INSTALL_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  });
  const { extendEmployeeTasks } = await import('../server/tasks/employee-task-extension.mjs');
  tasks = await extendEmployeeTasks({ close: async () => {}, runtimeOptions: () => null, ownsThread: () => false }, {
    stateRoot: root, projectRoot: root, runtimeMcp: runtime, registry: { list: () => [worker], require: employeeId => {
      if (employeeId === worker.id) return worker;
      throw Object.assign(Error('员工不存在'), { statusCode: 404, publicWorkError: true });
    } },
    projectIdentity: { list: () => [project] },
    modelProviders: { providers: () => [{ id: 'fixture', defaultModel: 'test', models: [{ model: 'test', displayName: '来源助手' }] }],
      isProviderConfigured: async () => true, resolveRoute: route => route, getClient: async () => native },
    bindings: { findByRuntimeSession: () => null, bindRuntime: async () => {} },
    execution: { getStatus: thread => ({ active: thread === id, turnId: 'original-turn' }) },
    providerForThread: async thread => thread === id ? 'fixture' : null,
    registerSession: async () => {},
    conversations: { getSessionResumeInfo: async () => ({ cwd: root, model: 'test' }), listSessions: async () => [] },
    queue: { list: () => [], enqueue: async entry => {
      notices.push(entry);
      originalTurns.push({ id: 'receipt', items: [{ type: 'userMessage', content: [{ text: entry.text }] }] });
      return { id: entry.submissionId, state: 'pending' };
    } },
  });
  routes = externalRoutes({ projectRoot: root, tasks, conversations: {}, directory: { list: async () => ({ projects: [project] }) } });
  const cfg = tasks.runtimeOptions({ id }).resume.config['mcp_servers.negus'];
  const call = async (args, expectedError = false) => {
    const reply = await fetch(cfg.url, { method: 'POST', headers: { ...cfg.http_headers,
      accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'source_task', arguments: args } }) });
    const { result } = await reply.json();
    assert.ok(result);
    assert.equal(Boolean(result.isError), expectedError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const { delegates } = await call({ action: 'list_tasks', delegatesOnly: true });
  assert.deepEqual(delegates, [{ id: worker.id, name: worker.name, responsibility: worker.responsibility }]);
  const request = { action: 'delegate_task', requestId: 'ordinary-delegate', title: '检查配置', instructions: '核对' };
  await call({ ...request, agentId: 'off-roster' }, true);
  const receipt = await call({ ...request, agentId: delegates[0].id });
  assert.ok(receipt.startup.confirmed);
  assert.deepEqual(receipt.source.actor, { id: 'assistant:' + id, name: '来源助手' });
  await until(() => tasks.deliveries().find(row => row.taskId === receipt.id && row.state === 'delivered'));
  assert.equal(tasks.taskById(receipt.id).result, '核对完成');
  assert.deepEqual(notices.map(row => row.threadId), [id]);
  assert.ok(notices[0].text.includes(receipt.id));
});

test('group MCP delegates from background to an employee outside the room and plan', { timeout: 10000 }, async t => {
  const f = await groupFixture(t);
  const opening = f.call({ action: 'create_background_task', requestId: 'backend', title: '后台', instructions: '核对' });
  const backend = await f.startGate(row => row.background);
  backend.release();
  assert.equal((await opening).startup.confirmed, true);
  const { delegates } = await f.callAs(backend.task.id, { action: 'list_tasks', delegatesOnly: true });
  assert.ok(delegates.some(employee => employee.id === 'outside'));
  const dispatch = f.callAs(backend.task.id, { action: 'delegate_task', requestId: 'outside', agentId: 'outside', title: '群外', instructions: '复核' });
  const child = await f.startGate(row => row.agentId === 'outside');
  child.release();
  assert.equal((await dispatch).startup.confirmed, true);
  f.finish(f.service.taskById(child.task.id), '复核通过');
  await f.delivered(child.task.id);
  const { task } = await f.action('task_get', { task: child.task.id });
  const webTask = (await f.readWebTasks()).find(row => row.id === task.id);
  assert.equal(task.result, '复核通过');
  assert.equal(task.state, 'completed');
  assert.equal(task.parentTaskId, backend.task.id);
  assert.equal(task.actor.id, 'owner');
  assert.equal(task.result, webTask.result);
  assert.equal(f.room.getAgent('outside'), null);
  f.finish(f.service.taskById(backend.task.id), '后台完成');
  await f.delivered(backend.task.id);
});

test('group MCP edits across authors and shares across projects outside the roster; web reads the same records', { timeout: 10000 }, async t => {
  const f = await groupFixture(t, [], { targetProject: 'other' });
  const edited = await f.action('room_message_edit', { room: 'room', message: f.request.id,
    requestId: 'edit-1', expectedText: f.request.text, text: '修订内容' });
  const webEdit = (await f.webSnapshot()).messages.find(row => row.id === f.request.id);
  assert.equal(edited.message.text, '修订内容');
  assert.equal(webEdit.authorId, 'fixture-user');
  assert.equal(edited.message.editedBy.id, webEdit.editedBy.id);
  assert.notEqual(webEdit.authorId, webEdit.editedBy.id);
  const original = await f.room.addMessage({ type: 'agent', authorId: 'owner', authorName: '负责人', agentId: 'owner', text: '分享原文' });
  const request = { sourceRoom: 'room', targetRoom: 'target', message: original.id, requestId: 'share-1' };
  const { rooms } = await f.action('room_share_targets', { sourceRoom: 'room', message: original.id });
  const target = rooms.find(room => room.id === 'target');
  assert.equal(target.projectId, 'other');
  assert.equal('requiresApproval' in target, false);
  const receipt = await f.action('room_share', request);
  assert.equal(receipt.approval, undefined);
  const copied = receipt.message;
  const webCopy = (await f.webSnapshot('target')).messages.find(row => row.id === copied.id);
  assert.equal(copied.authorId, 'owner');
  assert.equal(webCopy.authorId, original.authorId);
  assert.equal(webCopy.text, original.text);
  assert.equal(webCopy.sharedBy.id, copied.sharedBy.id);
  assert.notEqual(copied.sharedBy.id, copied.authorId);
  assert.equal((await f.action('room_share', request)).message.id, copied.id);
});

test('group MCP follows up in another room on the existing thread and records the terminal result', { timeout: 10000 }, async t => {
  const f = await groupFixture(t);
  const target = await f.prepareTargetTask();
  const input = { action: 'followup_background_task', taskId: target.task.id, requestId: 'cross-room', instructions: '补充要求' };
  const receipt = await f.call(input);
  assert.equal(receipt.threadId, target.task.runtime.threadId);
  assert.equal((await f.call(input)).submissionId, receipt.submissionId);
  const followup = await target.finish(receipt.submissionId);
  const { task } = await f.action('task_get', { task: followup.id });
  const web = (await f.readWebTasks('target')).find(row => row.id === task.id);
  assert.equal(task.state, 'completed');
  assert.equal(task.result, '追加完成');
  assert.equal(task.result, web.result);
  const original = (await f.readWebTasks('target')).find(row => row.id === target.task.id);
  assert.equal(original.inputs.find(row => row.requestId === 'cross-room').actor.id, 'owner');
});

test('group MCP stops a task from a different connection and reads the terminal task with the web', { timeout: 10000 }, async t => {
  const f = await groupFixture(t);
  const opening = f.call({ action: 'create_background_task', requestId: 'stoppable', title: '待停止', instructions: '核对' });
  const backend = await f.startGate(row => row.background);
  backend.release();
  assert.equal((await opening).startup.confirmed, true);
  await f.action('task_stop', { task: backend.task.id, requestId: 'stop-1' });
  await until(() => f.service.taskById(backend.task.id).state === 'interrupted');
  const { task } = await f.action('task_get', { task: backend.task.id });
  const web = (await f.readWebTasks()).find(row => row.id === task.id);
  assert.equal(task.state, 'interrupted');
  assert.deepEqual(task.stoppedBy, web.stoppedBy);
  assert.notEqual(task.stoppedBy.id, task.actor.id);
});
