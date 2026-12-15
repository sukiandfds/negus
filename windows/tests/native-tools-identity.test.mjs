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

    const hint = '此操作需要 Negus 会话运行身份。外部助手可用 connection_status 加个人主项目编号查看共享账号状态。';
    const reason = '此操作仅限 Negus 会话运行身份。';
    const cases = [
      ['cloudflare_status', {}, hint],
      ['cloudflare_discover', {}, hint],
      ['cloudflare_call', toolCall('search', {}), reason],
      ['request_secret_input', { thread: 'thread', kind: 'google', label: 'test', instruction: 'test' }, reason],
      ['computer_permissions', {}, reason],
      ['computer_open_url', { url: 'https://example.org' }, reason],
    ];
    if (!nativeTools) cases.push(
      ['computer_screenshot', {}, reason],
      ['computer_click', { x: 1, y: 1 }, reason],
      ['computer_type_text', { text: 'test' }, reason],
      ['computer_press_key', { key_code: 36 }, reason],
      ['computer_scroll', { lines: 1 }, reason],
    );
    for (const [name, args, expected] of cases) {
      const result = await client.callTool(toolCall(name, args));
      assert.equal(result.isError, nativeTools ? undefined : true, name);
      if (!nativeTools) assert.equal(JSON.parse(result.content[0].text).error, expected, name);
    }
    assert.deepEqual(calls, nativeTools ? ['status', 'tools', 'tools', 'search', 'thread', 'permissions', 'open-url'] : []);
  });
}
