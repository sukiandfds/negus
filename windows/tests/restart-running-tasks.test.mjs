import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

test('direct restart checkpoints running work while the foreground is busy and resumes the same task', { timeout: 10000 }, async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'negus-direct-restart-'));
  process.env.NEGUS_INSTALL_ROOT = root;
  const { externalAccess } = await import('../server/external-assistant/access.mjs');
  const { externalRoutes } = await import('../server/external-assistant/routes.mjs');
  const { createMaintenanceGate } = await import('../server/http/maintenance-gate.mjs');
  const { sendJson } = await import('../server/http/request-utils.mjs');
  const { createTaskKernel } = await import('../server/tasks/task-kernel.mjs');
  const { stopWhenIdle, resumeReleaseTasks } = await import('../../scripts/negus-backend.mjs');
  const { restartWithRecovery } = await import('../../scripts/negus-supervisor.mjs');
  const { maintenanceKey, root: installationRoot } = await import('../../scripts/negus-service-common.mjs');
  assert.equal(installationRoot, root);
  await maintenanceKey();
  const stateFile = path.join(root, 'tasks.json');
  const starts = [];
  let finishOld, markDelivered;
  const delivered = new Promise(resolve => { markDelivered = resolve; });
  const input = name => ({ kind: 'assistant', requestKey: name, lane: name, conversationId: name,
    agentId: 'employee', workProjectId: 'project', title: name, instructions: name });
  let kernel, gate, client;
  const args = { stateFile, deliver: async ({ task }) => {
    if (task.title === 'running') markDelivered();
  } };
  const boot = async runtime => {
    kernel = await createTaskKernel({ ...args, runtime });
    gate = createMaintenanceGate({ projectRoot: root, busyReasons: () => ['execution'],
      tasks: { releaseHold: kernel.releaseHold, pauseRelease: kernel.pauseRelease, resumeRelease: kernel.resumeRelease } });
  };
  await boot({
    async execute(task, controls) {
      starts.push([task.id, 'old']);
      await controls.started({ threadId: task.title, turnId: 'old-turn' });
      if (task.title === 'completed') return { status: 'completed', text: 'done' };
      return new Promise(resolve => { finishOld = resolve; });
    },
    async pause(task, save) {
      await save({ operations: [], lastItemId: 'progress' });
      finishOld({ status: 'interrupted', releaseInterrupted: true, final: { operations: [], lastItemId: 'progress' } });
    },
  });
  const active = await kernel.enqueue(input('running'));
  const completed = await kernel.enqueue(input('completed'));
  await kernel.waitForStart(active.id);
  await kernel.waitForStart(completed.id);
  while (kernel.get(completed.id).state !== 'completed') await new Promise(resolve => setImmediate(resolve));

  const directory = { list: async () => ({ projects: [{ projectId: 'project', conversations: [] }] }) };
  const external = externalRoutes({ projectRoot: root, directory, conversations: {},
    tasks: { tasks: () => kernel.list(), deliveries: () => kernel.deliveries() } });
  const access = externalAccess(root);
  await access.grant(0, ['project'], new Set(['project']), false, 'restart-test', 'read');
  const { secret } = await access.issue(1, 'restart-test');
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (gate(req, res, url)) return;
      if (url.pathname === '/mcp/muse') await external.mcp(req, res, url);
      else if (url.pathname === '/api/project') sendJson(res, { root, mode: 'interactive' });
      else { res.setHeader('content-type', 'text/html'); res.end('<p>Negus</p>'); }
    } catch (error) {
      sendJson(res, { error: error.message }, error.statusCode || 500);
    } finally { gate.release(req); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await client?.close();
    await new Promise(resolve => server.close(resolve));
    await kernel.close();
    await rm(root, { recursive: true, force: true });
  });
  const cfg = { port: server.address().port, state: { pid: process.pid }, token: 'fixture' };
  await assert.rejects(stopWhenIdle(cfg, { releaseId: 'automatic-release',
    stop: async () => assert.fail('automatic release must not interrupt busy work') }),
  error => error.deferred === true && /execution/.test(error.message));
  assert.equal(kernel.get(active.id).state, 'running');
  assert.equal(kernel.releaseHold(), '');
  const candidate = { id: 'candidate' };
  const result = await restartWithRecovery({
    candidate, publish: async () => {}, record: async () => {}, saveActive: async () => {},
    cleanFailed: async () => assert.fail('unexpected rollback'),
    stop: () => stopWhenIdle(cfg, { handoff: true, releaseId: 'direct-restart', stop: async () => {
      const snapshot = JSON.parse(await readFile(stateFile, 'utf8'));
      assert.equal(snapshot.releaseHold, 'direct-restart');
      assert.deepEqual(snapshot.tasks.filter(task => task.resume).map(task => task.id), [active.id]);
      assert.equal(snapshot.tasks.find(task => task.id === active.id).resume.lastItemId, 'progress');
      await kernel.close();
      cfg.state = null;
    } }),
    launch: async () => {
      await boot({ async execute(task, controls) {
        starts.push([task.id, 'new']);
        assert.equal(task.resume.turnId, 'old-turn');
        await controls.started({ threadId: task.runtime.threadId, turnId: 'new-turn' });
        return { status: 'completed', text: 'resumed' };
      } });
      assert.equal(kernel.get(active.id).state, 'paused');
      cfg.state = { pid: process.pid };
      return { pid: process.pid };
    },
    resume: id => resumeReleaseTasks(cfg, id),
  });
  assert.equal(result.state, 'started');
  await delivered;
  client = new Client({ name: 'restart-test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:' + cfg.port + '/mcp/muse'),
    { requestInit: { headers: { authorization: 'Bearer ' + secret } } }));
  const reply = await client.callTool({ name: 'task_get', arguments: { project: 'project', task: active.id } });
  assert.ok(!reply.isError, JSON.stringify(reply));
  const { task } = JSON.parse(reply.content[0].text);
  assert.deepEqual([task.id, task.threadId, task.turnId, task.state, task.result],
    [active.id, 'running', 'new-turn', 'completed', 'resumed']);
  assert.deepEqual(starts, [[active.id, 'old'], [completed.id, 'old'], [active.id, 'new']]);
  assert.equal(kernel.deliveries().filter(row => row.taskId === active.id).length, 1);
});
