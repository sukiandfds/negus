import { toolCall } from './fixtures/mcp-call.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { extendEmployeeTasks } from '../server/tasks/employee-task-extension.mjs';
import { dispatchMcpHttp } from '../server/external-assistant/mcp-http.mjs';
import { until } from './fixtures/until.mjs';
import { projectEvents } from '../server/external-assistant/project-events.mjs';

for (const mode of ['runtime', 'explicit', 'unbound', 'invalid', 'retry', 'restart',
  'delegate', 'followup', 'parent-archived', 'parent-foreign', 'runtime-first'])
test('MCP assistant result ' + mode, { timeout: 10000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'assistant-result-'));
  const oldRoot = process.env.NEGUS_INSTALL_ROOT;
  process.env.NEGUS_INSTALL_ROOT = root;
  let tasks;
  t.after(async () => {
    await tasks?.close();
    if (oldRoot === undefined) delete process.env.NEGUS_INSTALL_ROOT;
    else process.env.NEGUS_INSTALL_ROOT = oldRoot;
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(path.join(root, 'runtime'));
  await writeFile(path.join(root, 'runtime/model-routing.json'), JSON.stringify({ version: 1, channels: [{ name: 'Fixture' }] }));
  await writeFile(path.join(root, 'runtime/model-defaults.json'), JSON.stringify({ providerId: 'fixture', model: 'test', effort: 'high' }));
  const project = { projectId: 'work', root, agentIds: ['worker'], conversations: [
    { threadId: 'chat' }, { threadId: 'explicit' }, { threadId: 'old', archived: true },
    { threadId: 'foreign', targetProjectId: 'other' },
  ] };
  const events = projectEvents(root);
  const notices = [], history = new Map();
  let runs = 0;
  const open = () => extendEmployeeTasks({ close: async () => {}, ownsThread: () => false }, {
    stateRoot: root, projectRoot: root, registry: { list: () => [], require: id => ({ id, name: 'Worker', projectRoot: root }) },
    bindings: { bindRuntime: async () => {} }, museMessages: { turnContext: () => ({}) },
    projectIdentity: { get: () => project }, execution: { getStatus: () => ({ phase: 'idle' }) },
    conversations: { createSession: async () => ({ threadId: 'child-' + runs }) }, registerSession: async () => {},
    providerForThread: async id => id.startsWith('child-') ? 'fixture' : 'origin',
    modelProviders: { modelEvents: { events }, providers: () => [{ id: 'fixture', displayName: 'Fixture', models: [{ model: 'test' }] }],
      isProviderConfigured: async () => true, resolveRoute: route => route, getClient: async route => ({
        subscribe: () => () => {},
        async request(method, { threadId, additionalContext }) {
          if (method === 'thread/read' && !threadId.startsWith('child-')) assert.equal(route.modelProviderId, 'origin');
          if (method === 'thread/read' || method === 'thread/resume')
            return { thread: { id: threadId, turns: history.get(threadId) || [] } };
          if (method === 'turn/start') {
            assert.ok(additionalContext['negus.project'].value.endsWith(project.projectId));
            runs++;
            return { turn: { id: 'turn-' + runs, status: 'completed', items: [{ type: 'agentMessage', text: 'fixture result' }] } };
          }
          throw Error(method);
        },
      }) },
    queue: { list: () => mode === 'restart' ? notices : [], enqueue: async entry => {
      notices.push(entry);
      history.set(entry.threadId, [{ items: [{ type: 'userMessage', content: [{ text: entry.text }] }] }]);
      if (mode === 'retry') throw Error('lost receipt');
      return { id: entry.submissionId, state: 'pending' };
    } },
  });
  tasks = await open();
  const local = ['unbound', 'delegate', 'followup', 'parent-archived', 'parent-foreign'].includes(mode);
  if (local) {
    await mkdir(path.join(root, 'runtime/local-mcp'));
    await writeFile(path.join(root, 'runtime/local-mcp/grant.json'), JSON.stringify({ id: 'fixture', projects: ['work'] }));
  }
  const authorize = async () => ({ id: 'runtime:fixture', actor: 'Fixture', revision: '1', runtime: true,
    projects: ['work'], threadIds: ['missing', 'foreign', 'old', 'chat'] });
  const call = async (name, args = {}, error = false) => {
    const routes = externalRoutes({ conversations: {}, tasks, events, projectRoot: root, directory: { list: async () => ({ projects: [project] }) } });
    const server = local ? routes.localServer() : routes.runtimeServer(authorize);
    const response = await dispatchMcpHttp(server,
      { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: toolCall(name, { project: 'work', ...args }) });
    const { result } = JSON.parse(response.body);
    assert.equal(Boolean(result?.isError), error, response.body.toString());
    return JSON.parse(result.content[0].text);
  };
  const create = { requestId: 'fixture-request', brief: 'check' };
  // 2026-12-17: a conversation of another project is a valid source. The caller's first open one is the default.
  if (mode === 'invalid') {
    for (const source of ['missing', 'old'])
      assert.match((await call('task_create', { ...create, source, requestId: source }, true)).error, /source/);
    assert.equal(tasks.tasks().length, 0);
    return;
  }
  const explicit = mode === 'explicit' || mode === 'runtime-first' || (local && mode !== 'unbound');
  const { task, startup } = await call('task_create', { ...create, ...(explicit && { source: 'explicit' }) });
  assert.ok(startup.confirmed, startup.error);
  const receipt = () => tasks.deliveries().find(d => d.taskId === task.id);
  await until(() => receipt());
  assert.equal(tasks.taskById(task.id).state, 'completed', tasks.taskById(task.id).error);
  if (mode === 'restart') {
    await until(() => notices.length);
    await tasks.close();
    tasks = await open();
  }
  if (mode === 'retry') {
    await until(() => receipt().state === 'failed');
    assert.equal(receipt().error, 'lost receipt');
    await tasks.retryDelivery(receipt().id);
  }
  await until(() => receipt().state === 'delivered' || receipt().state === 'failed');
  assert.equal(receipt().state, 'delivered', receipt().error);
  const activity = (await call('external_activity_list')).events.filter(e => e.tool === 'task_result' && e.objectId === task.id);
  assert.equal(activity.length, 1);
  assert.equal(runs, 1);
  assert.equal(notices.length, mode === 'unbound' ? 0 : 1);
  if (notices.length) {
    assert.equal(notices[0].threadId, explicit ? 'explicit' : 'foreign');
    assert.ok(notices[0].text.startsWith('[Negus任务结果 ' + task.id + ']'));
    assert.match(notices[0].text, /fixture result/);
  }
  if (!local && mode !== 'runtime-first') return;
  const row = project.conversations.find(c => c.threadId === 'explicit');
  if (mode === 'parent-archived') row.archived = true;
  if (mode === 'parent-foreign') row.targetProjectId = 'other';
  const before = notices.length;
  const child = mode === 'delegate'
    ? await call('task_delegate', { parent: task.id, employee: 'worker', brief: 'delegate', requestId: 'delegate' })
    : await call('task_followup', { task: task.id, text: 'follow up', requestId: 'followup' });
  assert.ok(child.startup.confirmed, child.startup.error);
  const delivered = await until(() => tasks.deliveries().find(d => d.taskId === child.task.id && ['delivered', 'failed'].includes(d.state)));
  assert.equal(delivered.state, 'delivered', delivered.error);
  const expected = mode === 'runtime-first' ? 'foreign' : ['delegate', 'followup', 'parent-foreign'].includes(mode) ? 'explicit' : undefined;
  assert.equal(tasks.taskById(child.task.id).source.threadId, expected);
  assert.equal(notices.length - before, expected ? 1 : 0);
  if (expected) {
    assert.equal(notices.at(-1).threadId, expected);
    assert.ok(notices.at(-1).text.startsWith('[Negus任务结果 ' + child.task.id + ']'));
  }
});
