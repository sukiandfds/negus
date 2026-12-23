import { toolCall } from './fixtures/mcp-call.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createConversationRoutes } from '../server/conversations/routes/conversation-routes.mjs';
import { createExecutionTracker } from '../server/execution/execution-tracker.mjs';
import { externalAccess } from '../server/external-assistant/access.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { sendJson } from '../server/http/request-utils.mjs';
import { createTaskKernel } from '../server/tasks/task-kernel.mjs';

const startTurn = (execution, threadId, id) => execution.handleProtocolMessage({
  method: 'turn/started', params: { threadId, turn: { id } },
});

test('MCP stops a turn before the provider responds; reopening preserves the stop reason', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-user-stop-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const stateFile = path.join(projectRoot, 'execution.json');
  const execution = createExecutionTracker({ stateFile, broadcast() {} });
  t.after(() => execution.close());
  startTurn(execution, 'stopped', 'one');
  startTurn(execution, 'running', 'two');
  for (let i = 0; i < 50; i++) startTurn(execution, 'other-' + i, 'other');
  startTurn(execution, 'comparison', 'three');
  let interrupts = 0;
  const conversations = {
    getGoal: async () => ({ goal: null }),
    async interrupt(threadId, turnId) {
      interrupts++;
      assert.deepEqual([threadId, turnId], ['stopped', 'one']);
      // Reopen from disk before any provider terminal event or graceful close.
      const restarted = createExecutionTracker({ stateFile, broadcast() {} });
      assert.equal(restarted.getStatus('stopped').phase, 'interrupted');
      assert.equal(restarted.getStatus('stopped').interruptionReason, 'userStop');
      assert.equal(restarted.getStatus('comparison').interruptionReason, 'serviceRestart');
    },
  };
  const conversationRoutes = createConversationRoutes({ projectRoot: process.cwd(), conversations, execution });
  const directory = { list: async () => ({ projects: [{ projectId: 'work', conversations: [{ threadId: 'stopped' }] }] }) };
  const external = externalRoutes({ projectRoot, directory, execution, conversations, conversationRoutes });
  const access = externalAccess(projectRoot);
  const { secret } = await access.issue(0, 'stop-test');
  const server = createServer(async (req, res) => {
    try { await external.mcp(req, res, new URL(req.url, 'http://localhost')); }
    catch (error) { sendJson(res, { error: error.message }, error.statusCode || 500); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new Client({ name: 'stop-test', version: '1' });
  t.after(async () => {
    await client.close();
    await new Promise(resolve => server.close(resolve));
  });
  await client.connect(new StreamableHTTPClientTransport(
    new URL('http://127.0.0.1:' + server.address().port + '/mcp/muse'),
    { requestInit: { headers: { authorization: 'Bearer ' + secret } } },
  ));
  const stale = await client.callTool(toolCall('turn_interrupt', {
    project: 'work', thread: 'stopped', turn: 'old', requestId: 'stop-stale',
  }));
  assert.ok(stale.isError);
  assert.equal(interrupts, 0);
  const result = await client.callTool(toolCall('turn_interrupt', {
    project: 'work', thread: 'stopped', turn: 'one', requestId: 'stop-once',
  }));
  assert.ok(!result.isError, JSON.stringify(result));
  assert.equal(interrupts, 1);
});

test('conversation stop cancels an employee task queued for release recovery', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'negus-queued-stop-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const stateFile = path.join(root, 'tasks.json');
  const tasks = ['continues', 'stops'].map(id => ({
    id, kind: 'delegation', state: 'paused', lane: 'shared', conversationId: id, cancelRequested: false,
    runtime: { threadId: id, turnId: 'original' },
    resume: { job: 'release', threadId: id, turnId: 'original' },
  }));
  await writeFile(stateFile, JSON.stringify({ version: 1, releaseHold: 'release', tasks, deliveries: [] }));
  const starts = [];
  let resolveRunning, releaseRunning;
  const nativeStarted = new Promise(resolve => { resolveRunning = resolve; });
  const finished = new Promise(resolve => { releaseRunning = resolve; });
  const args = { stateFile, deliver: async () => ({}), runtime: {
    async execute(task, controls) {
      starts.push(task.id);
      await controls.started({ threadId: task.id, turnId: 'resumed' });
      resolveRunning();
      await finished;
      return { status: 'completed' };
    },
  } };
  const kernel = await createTaskKernel(args);
  t.after(() => kernel.close());
  await kernel.resumeRelease('release');
  await nativeStarted;
  assert.equal(kernel.get('stops').state, 'queued');
  const binding = { conversationId: 'stops', conversationKind: 'task', runtimeSessionId: 'stops' };
  const execution = createExecutionTracker({ broadcast() {} });
  execution.publishStatus('stops', { phase: 'interrupted', turnId: 'original' });
  const route = createConversationRoutes({ projectRoot: process.cwd(),
    execution, agentTasks: { ownsThread: id => id === 'stops', tasks: kernel.list, cancelTask: kernel.cancel },
    agentConversationStore: { resolve: async () => binding },
  });
  const request = Readable.from([Buffer.from(JSON.stringify({ threadId: 'stops', conversationId: 'stops', turnId: 'original' }))]);
  request.method = 'POST';
  const response = { writeHead(status) { this.status = status; }, end() {} };
  await route(request, response, new URL('http://localhost/api/session/interrupt'));
  assert.equal(response.status, 202);
  assert.equal(kernel.get('stops').cancelRequested, true);
  releaseRunning();
  await kernel.close();
  const restarted = await createTaskKernel({ ...args, runtime: {
    ...args.runtime, observe: async () => ({ status: 'completed' }),
  } });
  t.after(() => restarted.close());
  assert.equal(restarted.get('stops').state, 'interrupted');
  assert.equal(restarted.get('stops').cancelRequested, true);
  assert.deepEqual(starts, ['continues']);
});
