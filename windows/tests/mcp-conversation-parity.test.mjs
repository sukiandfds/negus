import { actionSchema, toolCall } from './fixtures/mcp-call.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { featureUsage } from '../server/http/feature-usage.mjs';
import { projectEvents } from '../server/external-assistant/project-events.mjs';
import { externalAccess } from '../server/external-assistant/access.mjs';
import { externalMessages } from '../server/external-assistant/messages.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { listenLocalMcp } from '../server/external-assistant/local.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { createConversationMessageRoutes } from '../server/conversations/routes/conversation-message-routes.mjs';
import { createSubmissionStore } from '../server/conversations/submission-store.mjs';
import { sendJson } from '../server/http/request-utils.mjs';

test('remote and built-in MCP share webpage submission, readback and attribution', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'ng-mcp-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const directory = { list: async () => ({ projects: [{ projectId: 'work', conversations: [{ threadId: 'thread-a' }] }] }) };
  const submissionStore = createSubmissionStore();
  const museMessages = externalMessages(projectRoot, { directory: () => directory, submissions: submissionStore });
  const calls = [], events = [];
  const conversations = {
    async sendMessage(thread, text, attachments, submissionId) {
      calls.push({ thread, text, attachments, submissionId });
      return { turnId: 'turn-' + calls.length, status: 'completed' };
    },
  };
  const followUpQueue = { list: () => [] };
  const conversationRoutes = createConversationMessageRoutes({
    museMessages, conversations, execution: { getStatus: () => ({ active: false }) }, followUpQueue, submissionStore, media: { resolveMany: () => [] },
    authorizeAgentThread: async () => null, isEmployeeDirectBinding: () => false,
    publicAttachment: file => file, publishThreadEvent: (_, event) => events.push(event),
  });
  const usage = featureUsage(projectRoot);
  t.after(() => usage.close());
  const audit = projectEvents(projectRoot, usage);
  const external = externalRoutes({ events:audit, usage, projectRoot, directory, conversations, museMessages, followUpQueue, conversationRoutes });
  const access = externalAccess(projectRoot);
  const { secret } = await access.issue(0, 'claude-test');
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/mcp/muse') await external.mcp(req, res, url);
      else if (!await conversationRoutes(req, res, url)) sendJson(res, {}, 404);
    } catch (error) { sendJson(res, { error: error.message }, error.statusCode || 500); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (url, body, headers = {}) => fetch(base + url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }).then(response => response.json());
  const runtime = await listenRuntimeMcp(external.runtimeServer);
  t.after(() => runtime.close());
  const local = runtime.config('test-thread', () => ({ actor: 'Negus 助手', level: 'read', projects: ['work'] }))['mcp_servers.negus'];
  const connect = async (url, authorization) => {
    const client = new Client({ name: 'negus-parity-test', version: '1' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization } },
    }));
    return client;
  };
  const [remote, internal] = await Promise.all([
    connect(base + '/mcp/muse', 'Bearer ' + secret),
    connect(local.url, local.http_headers.Authorization),
  ]);
  const list = async client => (await client.listTools()).tools.map(({ name, inputSchema }) => [name, inputSchema]);
  const [remoteCatalogue, runtimeCatalogue] = await Promise.all([list(remote), list(internal)]);
  assert.deepEqual(runtimeCatalogue, remoteCatalogue);
  if (process.getuid) {
    const privateDir = path.join(projectRoot, 'runtime', 'local-mcp');
    const scripts = path.join(projectRoot, 'scripts');
    const bridge = path.join(scripts, 'negus-mcp.mjs');
    await mkdir(privateDir, { recursive: true, mode: 0o700 });
    await mkdir(scripts);
    await Promise.all([
      copyFile(new URL('../../scripts/negus-mcp.mjs', import.meta.url), bridge),
      symlink(realpathSync(new URL('../../node_modules', import.meta.url)), path.join(projectRoot, 'node_modules'), 'dir'),
      symlink(realpathSync(new URL('..', import.meta.url)), path.join(projectRoot, 'windows'), 'dir'),
      writeFile(path.join(privateDir, 'grant.json'), JSON.stringify({ id: 'local-fixture', level: 'read', projects: ['work'] })),
      writeFile(path.join(projectRoot, 'runtime', 'negus-web-demo.json'), JSON.stringify({ pid: process.pid })),
    ]);
    const closeLocal = await listenLocalMcp(projectRoot, external.localServer);
    const stdio = new Client({ name: 'negus-local-parity-test', version: '1' });
    try {
      await stdio.connect(new StdioClientTransport({ command: process.execPath, args: [bridge] }));
      assert.deepEqual(await list(stdio), remoteCatalogue);
      const reply = await stdio.callTool(toolCall('project_list', {}));
      assert.equal(JSON.parse(reply.content[0].text).projects[0].projectId, 'work');
      assert.equal((await stdio.callTool(toolCall('project_get', { project: 'outside' }))).isError, true);
    } finally {
      await stdio.close();
      closeLocal();
    }
  }
  const schemas = remoteCatalogue.map(([name, inputSchema]) => ({ name, inputSchema }));
  assert.ok(actionSchema(schemas, 'message_submit').required.includes('submissionId'));
  assert.deepEqual(actionSchema(schemas, 'conversation_details').required, ['action','project','thread','section']);
  assert.match(actionSchema(schemas, 'conversation_create').description,/默认标题.*conversation_rename/);
  const invalidIds = [];
  for (const client of [remote, internal]) {
    const reply = await client.callTool(toolCall('conversation_rename', { project:'work', thread:'thread-a', title:'private-title' }));
    assert.equal(reply.isError, true);
    const {callId,error} = JSON.parse(reply.content[0].text);
    assert.match(error, /requestId/);
    assert.equal(usage.stateFor(callId), 'invalid');
    invalidIds.push(callId);
    const rows = (await audit.history('@access')).filter(row => row.callId === callId);
    assert.deepEqual(rows.map(row => [row.tool,row.state]), [['conversation_rename','invalid']]);
    assert.doesNotMatch(JSON.stringify(rows), /private-title/);
  }
  const db = new DatabaseSync(path.join(projectRoot,'runtime/usage/features.sqlite'), {readOnly:true});
  const attempts = db.prepare("SELECT call_id FROM attempts WHERE state='invalid' ORDER BY rowid").all();
  db.close();
  assert.deepEqual(attempts.map(row => row.call_id), invalidIds);
  assert.equal(new Set(invalidIds).size, 2);
  const failed = t.mock.method(audit,'append',async () => { throw Error('audit offline'); });
  const rejected = await remote.callTool(toolCall('conversation_details',{project:'work',thread:'thread-a'}));
  failed.mock.restore();
  const rejection = JSON.parse(rejected.content[0].text);
  assert.match(rejection.error,/section/);
  assert.equal(usage.stateFor(rejection.callId),'invalid');
  const request = { project: 'work', thread: 'thread-a', text: '远程助手提交', submissionId: 'assistant-1' };
  const call = (client, args) => client.callTool(toolCall('message_submit', args));
  assert.equal((await call(remote, { ...request, thread: 'missing' })).isError, true);
  assert.equal((await call(internal, { ...request, thread: 'missing' })).isError, true);
  assert.equal(calls.length, 0);
  const submit = async (client = remote, args = request) => {
    const reply = await call(client, args);
    assert.ok(!reply.isError, JSON.stringify(reply));
    return JSON.parse(reply.content[0].text);
  };
  const assistant = await submit(remote, {...request,project:'other'});
  assert.equal(assistant.state, 'accepted');
  assert.equal(assistant.turnId, 'turn-1');
  assert.equal((await submit()).submissionId, assistant.submissionId);
  const builtinText = '内置助手提交';
  const builtin = await submit(internal, { ...request, text: builtinText });
  assert.equal(builtin.state, 'accepted');
  await museMessages.checkSubmission('thread-a', builtin.submissionId, []);
  const browser = await post('/api/session/message', { threadId: 'thread-a', text: '网页提交', submissionId: 'user-1' });
  assert.equal(browser.turnId, 'turn-3');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(({ thread, text }) => [thread, text]), [
    ['thread-a', '远程助手提交'], ['thread-a', builtinText], ['thread-a', '网页提交'],
  ]);
  const receipt = await fetch(base + '/api/session/submission?threadId=thread-a&submissionId=' + assistant.submissionId)
    .then(response => response.json());
  assert.equal(receipt.turnId, assistant.turnId);
  assert.equal(events[0].authorName, 'claude-test');
  assert.equal(events[0].submissionId, assistant.submissionId);
  assert.equal(events.find(event => event.submissionId === builtin.submissionId).authorName, 'Negus 助手');
});
