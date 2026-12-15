import { actionSchema, toolCall } from './fixtures/mcp-call.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { isScreenLocked } from '../server/computer-control/computer-tools.mjs';

test('desktop tools use the common MCP and reject unauthorized or non-web requests', async t => {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-computer-'));
  t.after(() => fs.rm(projectRoot, { recursive: true, force: true }));
  const calls = [];
  const routes = externalRoutes({ projectRoot, conversations: {}, directory: { list: async () => ({ projects: [] }) },
    computerCommand: async args => { calls.push(args); return { result: 'ok' }; } });
  const runtime = await listenRuntimeMcp(routes.runtimeServer);
  t.after(() => runtime.close());
  const connect = async nativeTools => {
    const { url, http_headers } = runtime.config('client-' + nativeTools, () =>
      ({ actor: 'Negus 助手', nativeTools, level: 'read', projects: [] }))['mcp_servers.negus'];
    const client = new Client({ name: 'computer-test', version: '1' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: http_headers } }));
    return client;
  };
  const native = await connect(true);
  const limited = await connect(false);
  const { tools } = await native.listTools();
  for (const action of ['project_list', 'computer_open_url', 'public_source_read']) assert.ok(actionSchema(tools, action), action);
  const open = (client, url) => client.callTool(toolCall('computer_open_url', { url }));
  assert.equal((await open(native, 'file:///tmp/test')).isError, true);
  assert.equal((await open(limited, 'https://example.org')).isError, true);
  assert.equal((await open(native, 'https://example.org')).isError, undefined);
  assert.deepEqual(calls, [['open-url', 'https://example.org']]);
});

test('locked desktop is distinguished from missing system permissions', () => {
  assert.equal(isScreenLocked('"CGSSessionScreenIsLocked"=Yes'), true);
  assert.equal(isScreenLocked('"CGSSessionScreenIsLocked"=No'), false);
  assert.equal(isScreenLocked('"kCGSSessionOnConsoleKey"=Yes'), false);
});
