import { toolCall } from './fixtures/mcp-call.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createDot } from '../server/dot/briefing.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { extendEmployeeTasks } from '../server/tasks/employee-task-extension.mjs';
import { dispatchMcpHttp } from '../server/external-assistant/mcp-http.mjs';
import { until } from './fixtures/dot-fixture.mjs';

// Run the production handoff, native adapter, delivery and Dot projection. Only the
// provider and original chat are local fixtures. No production messages are sent.
for (const mode of ['ordinary HTTP', 'background HTTP', 'ordinary', 'background', 'delegate'])
test('Dot receives one final result for ' + mode, { timeout: 10000 }, async t => {
  const ordinary = mode.startsWith('ordinary');
  const http = mode.endsWith('HTTP');
  const reportStage = !http && !ordinary;
  const root = await mkdtemp(path.join(tmpdir(), 'dot-handoff-'));
  const oldRoot = process.env.NEGUS_INSTALL_ROOT;
  process.env.NEGUS_INSTALL_ROOT = root;
  let tasks, runtimeMcp, client;
  t.after(async () => {
    await client?.close();
    await tasks?.close();
    await runtimeMcp?.close();
    if (oldRoot === undefined) delete process.env.NEGUS_INSTALL_ROOT;
    else process.env.NEGUS_INSTALL_ROOT = oldRoot;
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(path.join(root, 'runtime'));
  await writeFile(path.join(root, 'runtime/model-routing.json'), JSON.stringify({ version: 1, channels: [{ name: 'Fixture' }] }));
  await writeFile(path.join(root, 'runtime/model-defaults.json'), JSON.stringify({ providerId: 'fixture', model: 'test', effort: 'high' }));
  const employee = { id: 'negus-assistant', name: 'Negus 助手', mainThreadId: 'home', projectRoot: root, modelProviderId: 'fixture' };
  const worker = { ...employee, id: 'developer', name: '研发', mainThreadId: 'worker' };
  const origin = ordinary ? 'chat' : employee.mainThreadId;
  const project = { projectId: 'work', root, ...(ordinary ? {} : { employeeId: employee.id, mainThreadId: origin }),
    conversations: [{ threadId: origin, conversationId: 'original' }] };
  const directory = { list: async () => ({ projects: [project] }) };
  const turns = [{ id: 'source', status: 'inProgress', items: [] }];
  const listeners = new Set(), notices = [];
  let childKey;
  const native = {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async request(method, params) {
      if (method === 'thread/read') return { thread: { id: params.threadId, turns: params.threadId === origin ? turns : [] } };
      if (method === 'thread/name/set') return {};
      if (method === 'thread/start') {
        childKey = params.config?.['mcp_servers.negus']?.key;
        return { thread: { id: 'child', turns: [] } };
      }
      if (method === 'turn/start' && reportStage) return { turn: { id: 'work-turn', status: 'inProgress' } };
      if (method === 'turn/start') return { turn: { id: 'work-turn', status: 'completed',
        items: [{ type: 'agentMessage', text: '本周简报已整理' }] } };
      throw Error(method);
    },
  };
  const execution = { getStatus: id => ({ active: id === origin, turnId: 'source' }) };
  let external;
  const leases = new Map();
  runtimeMcp = http ? await listenRuntimeMcp((...args) => external.runtimeServer(...args)) : {
    config(key, resolve, operations) {
      leases.set(key, { resolve, operations });
      return { 'mcp_servers.negus': { key } };
    },
    release: key => leases.delete(key), close() {},
  };
  tasks = await extendEmployeeTasks({ close: async () => {}, runtimeOptions: () => null, ownsThread: () => false }, {
    stateRoot: root, projectRoot: root, runtimeMcp, execution, registry: { list: () => [employee, worker], require: id => id === worker.id ? worker : employee },
    projectIdentity: { getForEmployee: () => project, list: () => [project] },
    modelProviders: { providers: () => [{ id: 'fixture', displayName: 'Fixture', models: [{ model: 'test' }] }],
      isProviderConfigured: async () => true, resolveRoute: route => route, getClient: async () => native },
    bindings: { bindRuntime: async () => {}, findByRuntimeSession: () => null },
    providerForThread: async id => id === origin ? 'fixture' : null, registerSession: async () => {},
    conversations: { getSessionResumeInfo: async () => ({ cwd: root, model: 'test' }) },
    queue: { list: () => [], enqueue: async entry => {
      notices.push(entry);
      turns.push({ id: 'receipt', items: [{ type: 'userMessage', content: [{ text: entry.text }] }] });
      return { id: entry.submissionId, state: 'pending' };
    } },
  });
  const deps = { projectRoot: root, tasks, execution, directory, conversations: {} };
  external = externalRoutes({ ...deps, dot: createDot(deps) });
  client = new Client({ name: 'dot-handoff-test', version: '1' });
  const config = (ordinary ? tasks.runtimeOptions({ id: origin }).resume.config : tasks.leaderConfig(employee.id))['mcp_servers.negus'];
  if (http) await client.connect(new StreamableHTTPClientTransport(new URL(config.url), { requestInit: { headers: config.http_headers } }));
  const call = async (name, args, key = config.key) => {
    if (!http) {
      const { resolve, operations } = leases.get(key);
      const authorize = async () => ({ ...await resolve(), id: key, revision: key, runtime: true });
      const response = await dispatchMcpHttp(external.runtimeServer(authorize, operations, key),
        { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: toolCall(name, args) });
      const { result } = JSON.parse(response.body);
      assert.ok(result && !result.isError, response.body.toString());
      return JSON.parse(result.content[0].text);
    }
    const reply = await client.callTool(toolCall(name, args));
    assert.ok(!reply.isError, reply.content[0].text);
    return JSON.parse(reply.content[0].text);
  };
  const child = await call(mode === 'delegate' ? 'delegate_task' : 'create_background_task', { ...(mode === 'delegate' && { agentId: worker.id }), requestId: 'weekly', title: '周报', instructions: '整理本周简报' });
  assert.equal(child.startup.confirmed, true, child.startup.error);
  if (reportStage) {
    assert.equal(childKey, (mode === 'delegate' ? 'employee-handoff:' : 'background:') + child.id);
    const report = () => call('report_background_progress', { requestId: 'stage-1', text: '已整理数据' }, childKey);
    for (const reply of await Promise.all([report(), report()])) assert.equal(reply.reported, true);
    assert.equal((await report()).reported, true);
    const progress = tasks.taskById(child.id).progress;
    assert.equal(progress.length, 1);
    const actor = mode === 'delegate' ? worker : employee;
    assert.deepEqual(progress[0].actor, { id: actor.id, name: actor.name });
    assert.equal(progress[0].text, '已整理数据');
    assert.equal(notices.length, 1);
    assert.equal(notices[0].threadId, origin);
    assert.ok(notices[0].text.startsWith(`[Negus任务阶段结果 ${child.id}]\n阶段结果：已整理数据`));
    assert.equal(turns.at(-1).items[0].content[0].text, notices.shift().text);
    for (const fn of listeners) fn({ method: 'turn/completed', params: { threadId: 'child',
      turn: { id: 'work-turn', status: 'completed', items: [{ type: 'agentMessage', text: '本周简报已整理' }] } } });
  }
  await until(() => tasks.deliveries().some(d => d.taskId === child.id && d.state === 'delivered'));
  const task = tasks.taskById(child.id);
  assert.equal(task.state, 'completed', task.error);
  assert.equal(Boolean(task.runtime.panelCheck), ordinary);
  assert.deepEqual(notices.map(n => n.threadId), [origin]);
  assert.match(notices[0].text, /状态：completed\n本周简报已整理/);
  const briefing = await call('dot_briefing', {});
  const result = briefing.sections.find(s => s.id === 'results').items.find(item => item.taskId === child.id);
  assert.equal(result.summary, '本周简报已整理');
  assert.equal(new URL(result.href, 'http://local.invalid').searchParams.get('thread'), origin);
});
