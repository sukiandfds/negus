import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { taskConversationOptions } from '../server/tasks/task-thread.mjs';
import { createTaskTools, employeeProgress } from '../server/tasks/task-tools.mjs';
import { backgroundChecks, checkWindow } from '../server/status-panel/task-check.mjs';

test('a background run uses the shared MCP catalogue, reports to its source once, and loses access on release', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-runtime-mcp-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const audit = [];
  const imageFile = path.join(projectRoot, 'generated.png');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await writeFile(imageFile, Buffer.from(png, 'base64'));
  const imageCalls = [];
  const secretRequests = [];
  const routes = externalRoutes({
    connection: { status: async () => ({ connected: true }) },
    openSecret: async (...args) => { secretRequests.push(args); return { requested: true }; },
    conversationImageClient: { edit: async args => {
      imageCalls.push(args);
      return { outputs: [{ path: imageFile, width: 1, height: 1 }] };
    } },
    imageCatalog: {
      listModels: async () => ['configured-image'],
      listPrices: async models => ({ prices: { [models[0]]: 1 } }),
    },
    modelDefaults: { read: async () => null }, conversations: { listModels: async () => [], getModelSelection: async () => null },
    projectRoot, directory: { list: async () => ({ projects: [
      { projectId: 'allowed', name: 'Allowed' }, { projectId: 'other', name: 'Other' },
    ] }) }, events: { append: async (_project, event) => audit.push(event) },
  });
  const runtime = await listenRuntimeMcp(routes.runtimeServer);
  t.after(() => runtime.close());
  let panel, now = 1000;
  const delivered = [];
  const monitor = backgroundChecks({
    now: () => now, read: () => panel, save: async value => { panel = value; },
    delay: () => 1, cancel: () => {}, notify: async (...args) => delivered.push(args),
  });
  await monitor.start();
  const actor = '后台技术研发';
  const { url, http_headers } = runtime.config('task:a', () => ({ actor, level: 'read', projects: ['allowed'] }),
    { reportProgress: async ({ requestId, text }) => {
      await monitor.progress(requestId, text);
      return { reported: true };
    } })['mcp_servers.negus'];
  const rpc = async (method, params, credential = http_headers) => {
    const response = await fetch(url, {
      method: 'POST', headers: { ...credential, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    return [response.status, await response.json()];
  };
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args }))[1].result;
  const data = reply => JSON.parse(reply.content[0].text);
  const [, catalog] = await rpc('tools/list');
  assert.ok(catalog.result?.tools.some(tool => tool.name === 'project_list'), JSON.stringify(catalog));
  assert.ok(catalog.result.tools.some(tool => tool.name === 'report_background_progress'));
  const edit = catalog.result.tools.find(tool => tool.name === 'image_edit').inputSchema.properties;
  for (const field of ['inputs', 'model', 'quality', 'complexity', 'target_size', 'aspect_source_image_index'])
    assert.ok(edit[field], field);
  assert.deepEqual(data(await call('project_list', {})).projects.map(p => p.projectId), ['allowed']);
  assert.equal((await call('project_get', { project: 'other' })).isError, true);
  const imageArgs = { prompt: '保持参考顺序', image_paths: ['/fixture/second.png', '/fixture/first.png'], aspect_source_image_index: 2 };
  assert.equal((await call('edit_image', imageArgs)).isError, true);
  const native = runtime.config('native', () => ({ actor, level: 'read', projects: ['allowed'], nativeTools: true, threadIds: ['own-thread'] }))['mcp_servers.negus'];
  const [, imageReply] = await rpc('tools/call', { name: 'edit_image', arguments: imageArgs }, native.http_headers);
  assert.deepEqual(imageCalls, [imageArgs]);
  assert.equal(imageReply.result.content[1].data, png);
  assert.equal(imageReply.result.structuredContent.outputs[0].path, imageFile);
  assert.equal((await call('cloudflare_status', {})).isError, true);
  const [, cloud] = await rpc('tools/call', { name: 'cloudflare_status', arguments: {} }, native.http_headers);
  assert.equal(data(cloud.result).connected, true);
  const ask = thread => rpc('tools/call', { name: 'request_secret_input', arguments: {
    thread, kind: 'resend', label: '发信密钥', instruction: '从服务设置复制',
  } }, native.http_headers);
  assert.equal((await ask('other-thread'))[1].result.isError, true);
  assert.equal(data((await ask('own-thread'))[1].result).requested, true);
  assert.equal(secretRequests.length, 1);
  runtime.release('native');
  assert.deepEqual(data(await call('list_image_models', { project: 'allowed', pricing: true })), {
    callId: audit.find(event => event.tool === 'list_image_models').callId,
    models: ['configured-image'], default_model: 'configured-image', prices: { 'configured-image': 1 },
  });
  assert.equal((await call('list_image_models', { project: 'other' })).isError, true);
  now += 2000;
  const args = { requestId: 'result-1', text: '已验证阶段结果' };
  assert.equal(data(await call('report_background_progress', args)).reported, true);
  assert.equal(data(await call('report_background_progress', args)).reported, true);
  assert.deepEqual(delivered, [['result-1', '已验证阶段结果']]);
  assert.equal(panel.next, now + checkWindow);
  assert.ok(audit.some(event => event.actor === actor && event.tool === 'report_background_progress' && event.state === 'completed'));
  assert.equal((await call('create_background_task', {
    requestId: 'forbidden', title: '无转派权限', instructions: '执行',
  })).isError, true);
  const invocations = [];
  const handoffs = createTaskTools({ runtimeMcp: runtime, namespace: 'test-handoffs',
    identity: scope => ({ actor: scope, level: 'read', projects: ['allowed'] }),
    invoke: async (scope, input) => {
      invocations.push({ scope, input });
      return { startup: { confirmed: true }, taskId: 'child' };
    },
  });
  const ordinary = handoffs.config('pending')['mcp_servers.negus'];
  handoffs.bind('pending', 'source-thread');
  const dispatch = { requestId: 'handoff-1', title: '核查', instructions: '返回结果' };
  const [, reply] = await rpc('tools/call', { name: 'create_background_task', arguments: dispatch }, ordinary.http_headers);
  assert.equal(data(reply.result).taskId, 'child');
  assert.deepEqual(invocations, [{ scope: 'source-thread', input: { action: 'background', ...dispatch } }]);
  assert.ok(audit.some(event => event.actor === 'source-thread' && event.tool === 'create_background_task'));
  handoffs.release('source-thread');
  assert.equal((await rpc('tools/list', {}, ordinary.http_headers))[0], 403);
  assert.equal((await rpc('tools/list', {}, {}))[0], 403);
  runtime.release('task:a');
  assert.equal((await rpc('tools/list', {}))[0], 403);
});

test('reopened background conversations pass a shared MCP grant to the native resume request', () => {
  const thread = { id: 'background-thread' };
  const task = { id: 'background-task', background: true, agentId: 'employee', runtime: { reasoningEffort: 'high' } };
  const employee = { id: 'employee', projectRoot: '/tmp/negus-project' };
  const shared = { 'mcp_servers.negus': { url: 'http://127.0.0.1:1/mcp' } };
  const options = taskConversationOptions({
    thread, task, registry: { require: () => employee }, instructions: () => 'run',
    tools: { config() { assert.fail('background resume selected foreground handoff privileges'); } },
    backgroundConversationMcp: (...args) => { assert.deepEqual(args, [thread, task, employee]); return shared; },
  });
  assert.equal(options.resume.config['mcp_servers.negus'], shared['mcp_servers.negus']);
  assert.equal(options.resume.config['mcp_servers.negus_handoffs'].enabled, false);
  assert.equal(options.reloadToolsWhenIdle, true);
  assert.equal(options.turn.effort, 'high');
  const delegated = taskConversationOptions({
    thread, task: { ...task, background: false }, registry: { require: () => employee },
    instructions: () => 'run', tools: { config: () => shared },
  });
  assert.equal(delegated.reloadToolsWhenIdle, true);
  assert.equal(delegated.resume.config['mcp_servers.negus'], shared['mcp_servers.negus']);
});

test('employee progress without a source thread records the executor and claims no notification', async () => {
  const employee = { id: 'developer', name: '研发' };
  const task = { id: 'work', state: 'running', agentId: employee.id, source: {} };
  const recorded = [];
  const report = employeeProgress({ get: () => task, recordProgress: (...args) => recorded.push(args) },
    task, employee, () => assert.fail('missing source thread'));
  const args = { requestId: 'stage-1', text: '已检查' };
  assert.deepEqual(await report(args), { recorded: true, reported: false });
  assert.deepEqual(recorded, [[task.id, { id: args.requestId, text: args.text, actor: employee }]]);
  task.state = 'completed';
  await assert.rejects(report(args), { statusCode: 409 });
  assert.equal(recorded.length, 1);
});
