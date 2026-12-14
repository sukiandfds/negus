import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createOngoingDot } from '../../server/dot/ongoing.mjs';
import { extendEmployeeTasks } from '../../server/tasks/employee-task-extension.mjs';
import { createRequestHandler } from '../../server/http/request-handler.mjs';
import { createRealtimeHub } from '../../server/http/realtime-hub.mjs';
import { externalMessages } from '../../server/external-assistant/messages.mjs';
import { externalAccess } from '../../server/external-assistant/access.mjs';
import { createMediaService } from '../../server/media/media-service.mjs';
import { createArtifactService } from '../../server/artifacts/artifact-service.mjs';
import { createModelProviderService } from '../../server/models/model-provider-service.mjs';
import { listenRuntimeMcp } from '../../server/external-assistant/runtime-mcp.mjs';

export async function ongoingFixture({ staticDir, controlled = true, provider, route, readPublic } = {}) {
  const root = await mkdtemp('/tmp/negus-dot-ongoing-');
  const previousRoot = process.env.NEGUS_INSTALL_ROOT;
  process.env.NEGUS_INSTALL_ROOT = root;
  await mkdir(path.join(root, 'runtime'));
  await writeFile(path.join(root, 'runtime/model-routing.json'), JSON.stringify({ version: 1, channels: [{ name: '隔离模型' }] }));
  await writeFile(path.join(root, 'runtime/model-defaults.json'), JSON.stringify({ providerId: 'fixture', model: 'fixture-model', effort: 'high' }));
  const token = 'dot-browser-fixture-access';
  const main = 'dot-home', conversationId = 'dot-original';
  const employee = { id: 'negus-assistant', name: 'Negus 助理', mainThreadId: main, projectRoot: root, modelProviderId: 'fixture', model: 'fixture-model' };
  if (route) Object.assign(employee, { modelProviderId: route.modelProviderId, model: route.model, reasoningEffort: route.reasoningEffort });
  const entries = [
    { projectId: 'work', kind: 'employee', root, name: '验收项目', employeeId: employee.id, mainThreadId: main, mainConversationId: conversationId,
      conversations: [{ threadId: main, id: main, agentId: employee.id, role: 'main', main: true, conversationId, title: '原助理对话' }] },
    { projectId: 'private', kind: 'personal', name: '其他项目',
      conversations: [{ threadId: 'secret', role: 'conversation', title: '其他项目对话' }] },
  ];
  const binding = { conversationId, runtimeSessionId: main, conversationKind: 'direct', agentId: employee.id };
  const bindings = { findByRuntimeSession: (_, id) => id === main ? binding : null, resolve: ({ conversationId: id }) => id === conversationId ? binding : null };
  const directory = { list: async () => ({ projects: entries }) };
  const at = '2026-12-14T00:00:00.000Z';
  const session = () => ({ threadId: main, id: main, title: '原助理对话', updatedAt: at,
    messageCount: 1, sourceRevision: 'r1', hasMore: false,
    messages: [{ id: 'user-original', turnId: 'user-1', role: 'user', text: '请持续跟踪发布资料', createdAt: at }] });
  const conversations = { findSession: async () => session(), getSourceRevision: async () => 'r1' };
  const employeeRuntime = { ownsThread: id => id === main, supportsEmployee: () => true, ownsConversation: () => true,
    readSession: async () => session(), getSourceRevision: async () => 'r1', getGoal: async () => ({ goal: null }),
    getPendingUserInput: async () => null };
  const registry = { list: () => [employee], require: id => { assert.equal(id, employee.id); return employee; } };
  const roomDirectory = { list: () => [] };
  const multiAgentDirectory = new Map();
  const media = createMediaService({ uploadRoot: path.join(root, 'runtime/uploads') });
  const artifacts = await createArtifactService({ stateFile: path.join(root, 'runtime/artifacts.json'),
    allowedRoot: path.join(root, 'runtime/artifacts'), projectId: 'work', media, broadcast: () => {} });
  let isActive = true;
  const execution = { getStatus: id => ({ threadId: id, active: isActive, turnId: 'user-1', phase: isActive ? 'working' : 'idle', activities: [] }) };
  let clock = Date.parse(at), evidence = [{ id: 'release-a', title: '发布资料 A', kind: 'assistant', workProjectId: 'work',
    state: 'completed', result: '已完成九项中的七项', updatedAt: at, runtime: { threadId: 'release-a-thread' } },
    { id: 'private-proof', title: '越权不得进入模型', kind: 'assistant', workProjectId: 'private', state: 'completed', result: '私密', updatedAt: at }];
  const modelCalls = [], aborted = [];
  let override, faults = 0;
  const modelProviders = provider || createModelProviderService({
    projectRoot: root, providers: [{ id: 'fixture', displayName: '隔离模型', mode: 'responses',
      baseUrl: 'http://127.0.0.1:1/mock', defaultModel: 'fixture-model', models: [{ model: 'fixture-model' }] }],
    currentApiConfiguration: async () => null, sharedConfig: { readEntries: async () => [], readProviders: async () => [] },
    credentialStore: { isConfigured: async () => true, read: async () => 'fixture-not-a-credential' },
    fetchResponse: async (url, options) => {
      assert.equal(url, 'http://127.0.0.1:1/mock/responses');
      const request = JSON.parse(options.body), signal = options.signal;
      assert.equal(request.store, false);
      assert.equal(request.tools, undefined);
      const input = JSON.parse(request.input);
      assert.ok(!JSON.stringify(input).includes('private-proof'));
      const stage = request.instructions.startsWith('你是 Negus') ? input.task ? 'verify' : 'decide' : 'draft';
      modelCalls.push({ stage, input, model: request.model });
      signal.addEventListener('abort', () => aborted.push(stage), { once: true });
      const answer = await override?.(stage, input, signal);
      if (faults > 0) { faults--; throw Error('fixture provider error'); }
      const release = input.evidence.find(e => e.id === 'release-b') || input.evidence.find(e => e.id === 'release-a');
      const output = answer ?? (stage === 'draft' ? '可使用的发布核对草稿：' + release.result :
        stage === 'verify' ? { next: 'watch', reason: '对照交付记录核实草稿', memory: '已核对发布资料 A', evidence: [release.id],
          result: '核验成果：' + input.task.result, verifiedTask: true } :
        input.delegation && release.id === 'release-a' && !input.memory
          ? { next: 'delegate', reason: '需要草稿', memory: '', instruction: '核对发布资料并写草稿', evidence: [release.id] }
          : { next: 'watch', reason: '用项目记录检查真实变化', memory: '已核对 ' + release.title, evidence: [release.id],
            result: '交付核对：' + release.result });
      const completed = { type: 'response.completed', response: { status: 'completed', output: [{ content: [{ text:
        typeof output === 'string' ? output : JSON.stringify(output),
      }] }] } };
      return new Response('data: ' + JSON.stringify(completed) + '\n\n', { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  const events = createRealtimeHub();
  const museMessages = externalMessages(root, {});
  const access = externalAccess(root);
  const grant = await access.grant(0, ['work'], new Set(['work','private']), false, 'tester', 'work');
  const issued = await access.issue(grant.revision, 'tester');
  const readonly = await access.grant(issued.revision, ['work'], new Set(['work']), false, 'viewer', 'read');
  const readCredential = await access.issue(readonly.revision, 'viewer');
  let handler, dot, tasks;
  const runtime = await listenRuntimeMcp((...args) => handler.runtimeMcp(...args));
  const make = async () => {
    tasks = await extendEmployeeTasks({ tasks: () => evidence, close: async () => {}, hasPendingWork: () => false, ownsThread: () => false }, {
      projectRoot: root, stateRoot: path.join(root, 'runtime/employee-tasks'), registry, modelProviders,
      bindings, projectIdentity: { getForEmployee: () => entries[0], list: () => entries }, conversations, execution,
      runtimeMcp: runtime, broadcast: events.broadcast,
    });
    // The current source records come from a separate project task ledger.
    const list = tasks.tasks;
    tasks.tasks = () => [...evidence, ...list()];
    dot = await createOngoingDot({ projectRoot: root, directory, tasks, modelProviders, registry, media, artifacts, museMessages, roomDirectory,
      multiAgentDirectory, workspaceToken: token, broadcast: events.broadcast, access, readPublic, readOrigin: async () => session(),
      ...(controlled ? { now: () => clock, tickMs: 20, changeDelay: 5 } : { tickMs: 40, changeDelay: 20 }),
    });
    museMessages.setSupplementalReports(dot.reports);
    handler = createRequestHandler({
      token, project: '持续工作验收', projectRoot: root, ongoingDot: dot, employeeProjectDirectory: directory, roomDirectory, multiAgentDirectory, artifacts,
      ownerOptions: { configured: 'fixture-owner', request: async () => Response.json({ user: { id: 'fixture-owner', email: 'owner@fixture.invalid', emailVerified: true } }) },
      agentTasks: tasks, museMessages, realtime: events, workspace: {}, media, execution, conversations, employeeRuntime,
      agentConversationStore: bindings, followUpQueue: { list: () => [] }, contextManagement: { load: () => ({ phase: 'idle' }) },
      readAutomations: async () => ({ warnings: [], items: [] }),
      serveStatic: async (url, response) => {
        const name = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
        const content = staticDir && await readFile(path.join(staticDir, name)).catch(() => null);
        if (!content) return response.writeHead(404).end();
        const mime = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html' };
        response.writeHead(200, { 'Content-Type': mime[path.extname(name)] || 'application/octet-stream' }).end(content);
      },
    });
  };
  const closeService = async () => { await dot.close(); await tasks.close(); handler.close(); };
  await make();
  const server = createServer((req,res) => void handler(req,res));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const connected = [];
  async function connect(kind = 'external') {
    const native = kind === 'runtime' && tasks.leaderConfig(employee.id)['mcp_servers.negus'];
    const url = native ? new URL(native.url) : new URL('/mcp/muse',base);
    const headers = native ? native.http_headers : { Authorization: 'Bearer ' + (kind === 'readonly' ? readCredential.secret : issued.secret) };
    const client = new Client({ name: 'dot-ongoing-acceptance', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
    connected.push(client);
    return async (name, args, fails = false) => {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(Boolean(result.isError), fails, result.content[0].text);
      return JSON.parse(result.content[0].text);
    };
  }
  async function json(url, input, status = 200) {
    const r = await fetch(base + url, { headers: { cookie: 'codex_demo_token=' + token, 'content-type': 'application/json' },
      ...(input && { method: 'POST', body: JSON.stringify(input) }) });
    const result = await r.json();
    assert.equal(r.status, status, JSON.stringify(result));
    return result;
  }
  return { base, token, at, main, conversationId, entries, connect, json, modelCalls, aborted,
    async disconnect() { for (const client of connected.splice(0)) await client.close(); },
    preview: () => museMessages.summaries()(session()),
    setActive: flag => { isActive = flag; }, setOverride: fn => { override = fn; },
    task: id => tasks.taskById(id), tasks: () => tasks.tasks(), dotReports: () => dot.reports(main),
    failNext: () => { faults++; }, advance: ms => { clock += ms; },
    change(result, id = 'release-b') {
      clock += 100;
      evidence = [...evidence.filter(e => e.id !== id), { id, kind: 'assistant', title: '发布资料 B', workProjectId: 'work',
        state: 'completed', result, updatedAt: new Date(clock).toISOString(), runtime: { threadId: id + '-thread' } }];
    },
    async review(approval, decision) {
      const request = (input, owner = '') => fetch(base + '/api/external-assistant', { method: 'POST',
        headers: { cookie: 'codex_demo_token=' + token + '; ' + owner, 'content-type': 'application/json', origin: base },
        body: JSON.stringify(input) });
      const login = await request({ action: 'login', email: 'owner@fixture.invalid', code: '000001' });
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie').match(/negus_owner=[^;]+/)[0];
      const response = await request({ action: 'review', kind: 'action', project: 'work', ...approval, decision }, cookie);
      assert.equal(response.status, 200);
      return response.json();
    },
    async revoke() { const state = await access.status('tester'); await access.revoke(state.revision, 'tester'); },
    async restart() { await closeService(); await make(); },
    async close() {
      for (const client of connected) await client.close();
      await closeService();
      events.close();
      await runtime.close();
      museMessages.close();
      if (!provider) modelProviders.close();
      await artifacts.close();
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
      if (previousRoot === undefined) delete process.env.NEGUS_INSTALL_ROOT; else process.env.NEGUS_INSTALL_ROOT = previousRoot;
      await rm(root, { recursive: true, force: true });
    },
    delay,
  };
}
