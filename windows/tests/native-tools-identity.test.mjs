import { toolCall } from './fixtures/mcp-call.mjs';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { externalRoutes } from '../server/external-assistant/routes.mjs';

for (const nativeTools of [false, true]) {
  test('common MCP tools with ' + (nativeTools ? 'session' : 'local') + ' identity', async t => {
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-local-grant-'));
    t.after(() => rm(projectRoot, { recursive: true, force: true }));
    await mkdir(path.join(projectRoot, 'runtime/local-mcp'), { recursive: true });
    await writeFile(path.join(projectRoot, 'runtime/local-mcp/grant.json'), JSON.stringify({ id: 'fixture', projects: [] }));
    const calls = [];
    const routes = externalRoutes({
      projectRoot, conversations: {}, directory: { list: async () => ({ projects: [] }) },
      events: { append: async () => {} },
      computerCommand: async args => { calls.push(args[0]); return { result: 'ok' }; },
      connection: {
        status: () => { calls.push('status'); return { connected: true }; },
        tools: () => {
          calls.push('tools');
          return { tools: [{ name: 'search', inputSchema: { type: 'object' } }] };
        },
        call: ({ name }) => { calls.push(name); return { content: [] }; },
      },
      openSecret: thread => { calls.push(thread); return { opened: true }; },
    });
    const server = nativeTools ? routes.runtimeServer(async () => ({
      actor: 'Negus 助手', nativeTools, threadIds: ['thread'], projects: [], runtime: true, revision: '1',
    })) : routes.localServer();
    const client = new Client({ name: 'identity-test', version: '1' });
    const [left, right] = InMemoryTransport.createLinkedPair();
    await server.connect(left);
    t.after(() => server.close());
    await client.connect(right);
    t.after(() => client.close());

    const status=await client.callTool(toolCall('cloudflare_status',{}));
    const discover=await client.callTool(toolCall('cloudflare_discover',{}));
    assert.equal(JSON.parse(status.content[0].text).connected,true);
    assert.equal(JSON.parse(discover.content[0].text).toolCount,1);
    calls.length = 0;
    const cases = [
      ['cloudflare_call', toolCall('search', {})],
      ['request_secret_input', { thread: 'thread', kind: 'google', label: 'test', instruction: 'test' }],
      ['computer_permissions', {}],
      ['computer_open_url', { url: 'https://example.org' }],
    ];
    if (!nativeTools) cases.push(
      ['computer_screenshot', {}],
      ['computer_click', { x: 1, y: 1 }],
      ['computer_type_text', { text: 'test' }],
      ['computer_press_key', { key_code: 36 }],
      ['computer_scroll', { lines: 1 }],
    );
    for (const [name, args] of cases) {
      const result = await client.callTool(toolCall(name, args));
      assert.equal(Boolean(result.isError), !nativeTools, name);
    }
    const effects = calls.filter(name => name !== 'status' && name !== 'tools');
    assert.deepEqual(effects.sort(), nativeTools ? ['open-url', 'permissions', 'search', 'thread'] : []);
  });
}
