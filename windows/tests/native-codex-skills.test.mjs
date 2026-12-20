import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { nativeCodexRoutes } from '../server/execution/native-codex.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

const panelDefaults = ['social-link-notes', 'negus-image', 'idle-process-cleanup', 'skill-creator', 'skill-installer'];

function fixtureClient() {
  const skills = [
    ...panelDefaults,
    'cloudflare',
    'imagegen',
  ].map((name, index) => ({
    name,
    path: `/skills/${name}/SKILL.md`,
    enabled: true,
    description: `技能 ${index + 1}`,
  }));
  const writes = [];
  return {
    writes,
    client: {
      async request(method, params) {
        if (method === 'skills/list') {
          return { data: [{ errors: [], skills: structuredClone(skills) }] };
        }
        if (method === 'skills/config/write') {
          writes.push(params);
          skills.find(skill => skill.path === params.path).enabled = params.enabled;
          return { ok: true };
        }
        throw Error(`unexpected Codex method: ${method}`);
      },
    },
  };
}

async function callRoute(route, method, body, query = '') {
  const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  const request = Readable.from(payload ? [payload] : []);
  Object.assign(request, { method, headers: {}, url: '/api/codex/skills' + query });
  let status = 0;
  let result;
  const response = {
    setHeader() {},
    writeHead(code) { status = code; },
    end(data) { result = data && JSON.parse(data); },
  };
  await route(request, response, new URL(request.url, 'http://local.invalid'));
  if (status >= 400) throw Object.assign(new Error(result?.error || `status ${status}`), { statusCode: status });
  return result;
}

test('skill panel defaults hide non-panel skills while Codex availability stays enabled and persists per provider', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-skill-panel-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const fake = fixtureClient();
  const modelProviders = { getClient: async () => fake.client };
  const route = nativeCodexRoutes({ modelProviders, projectRoot });

  const initial = await callRoute(route, 'GET', undefined, '?provider=current');
  assert.equal(initial.errors, 0);
  assert.deepEqual(initial.items.filter(item => item.panelVisible).map(item => item.name), panelDefaults);
  assert.deepEqual(initial.items.filter(item => !item.panelVisible).map(item => item.name), ['cloudflare', 'imagegen']);
  assert.ok(initial.items.every(item => item.enabled));
  assert.equal(fake.writes.length, 0);

  const shown = await callRoute(route, 'POST', {
    path: '/skills/cloudflare/SKILL.md', name: 'cloudflare', panelVisible: true,
  }, '?provider=current');
  assert.equal(shown.items.find(item => item.name === 'cloudflare').enabled, true);
  assert.equal(shown.items.find(item => item.name === 'cloudflare').panelVisible, true);
  assert.equal(fake.writes.length, 0);

  const saved = JSON.parse(await readFile(
    path.join(projectRoot, 'runtime', 'codex-skill-panel-preferences.json'), 'utf8',
  ));
  assert.equal(saved.providers.current.cloudflare, true);
  const reopened = nativeCodexRoutes({ modelProviders, projectRoot });
  const afterRestart = await callRoute(reopened, 'GET', undefined, '?provider=current');
  assert.equal(afterRestart.items.find(item => item.name === 'cloudflare').panelVisible, true);

  const otherProvider = await callRoute(reopened, 'GET', undefined, '?provider=ccswitch_other');
  assert.equal(otherProvider.items.find(item => item.name === 'cloudflare').panelVisible, false);

  const disabled = await callRoute(reopened, 'POST', {
    path: '/skills/cloudflare/SKILL.md', name: 'cloudflare', enabled: false,
  }, '?provider=current');
  assert.equal(fake.writes.length, 1);
  assert.equal(disabled.items.find(item => item.name === 'cloudflare').enabled, false);
  assert.equal(disabled.items.find(item => item.name === 'cloudflare').panelVisible, true);

  const hidden = await callRoute(reopened, 'POST', {
    path: '/skills/social-link-notes/SKILL.md', name: 'social-link-notes', panelVisible: false,
  }, '?provider=current');
  assert.equal(fake.writes.length, 1);
  assert.equal(hidden.items.find(item => item.name === 'social-link-notes').enabled, true);
  assert.equal(hidden.items.find(item => item.name === 'social-link-notes').panelVisible, false);

  await assert.rejects(
    callRoute(reopened, 'POST', { name: 'cloudflare', path: '/skills/cloudflare/SKILL.md' }),
    /请选择助手可用或技能面板显示/,
  );
  await assert.rejects(
    callRoute(reopened, 'POST', { name: 'cloudflare', path: '/skills/cloudflare/SKILL.md', panelVisible: 'yes' }),
    /技能面板显示设置无效/,
  );
  await assert.rejects(
    callRoute(reopened, 'POST', { name: 'cloudflare', path: '/skills/moved/SKILL.md', panelVisible: true }),
    /技能目录已变化/,
  );
});

test('web and MCP share the skill panel preference and old enabled requests remain compatible', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-skill-mcp-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  await mkdir(path.join(projectRoot, 'runtime', 'local-mcp'), { recursive: true });
  await writeFile(path.join(projectRoot, 'runtime', 'local-mcp', 'grant.json'), JSON.stringify({ id: 'fixture', projects: [] }));
  const fake = fixtureClient();
  const modelProviders = { getClient: async () => fake.client };
  const route = nativeCodexRoutes({ modelProviders, projectRoot });
  const external = externalRoutes({
    projectRoot,
    conversations: {},
    modelProviders,
    conversationRoutes: route,
    events: { append: async () => {} },
    directory: { list: async () => ({ projects: [{ projectId: 'p', name: 'p', root: projectRoot, conversations: [] }] }) },
  });
  const server = external.localServer();
  const client = new Client({ name: 'skill-panel-test', version: '1' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  await server.connect(left);
  await client.connect(right);
  t.after(() => server.close());
  t.after(() => client.close());
  const call = async (name, args) => {
    const result = await client.callTool(toolCall(name, args));
    const payload = JSON.parse(result.content[0].text);
    return { error: result.isError ? payload.error : '', payload };
  };

  const listed = await call('codex_skill_list', { project: 'p' });
  assert.equal(listed.error, '');
  assert.deepEqual(listed.payload.items.filter(item => item.panelVisible).map(item => item.name), panelDefaults);
  assert.equal(listed.payload.items.every(item => item.enabled === true), true);

  const shown = await call('codex_skill_set', {
    project: 'p', name: 'cloudflare', panelVisible: true, requestId: 'panel-1',
  });
  assert.equal(shown.error, '');
  assert.equal(shown.payload.item.panelVisible, true);
  assert.equal(shown.payload.item.enabled, true);
  assert.equal(fake.writes.length, 0);
  const web = await callRoute(route, 'GET', undefined, '?provider=current');
  assert.equal(web.items.find(item => item.name === 'cloudflare').panelVisible, true);

  const hidden = await callRoute(route, 'POST', {
    path: '/skills/social-link-notes/SKILL.md', name: 'social-link-notes', panelVisible: false,
  }, '?provider=current');
  assert.equal(hidden.items.find(item => item.name === 'social-link-notes').panelVisible, false);
  const mcpAfterWeb = await call('codex_skill_list', { project: 'p' });
  assert.equal(mcpAfterWeb.payload.items.find(item => item.name === 'social-link-notes').panelVisible, false);

  const oldCall = await call('codex_skill_set', {
    project: 'p', name: 'cloudflare', enabled: false, requestId: 'legacy-1',
  });
  assert.equal(oldCall.error, '');
  assert.equal(fake.writes.length, 1);
  assert.equal(oldCall.payload.item.enabled, false);
  assert.equal(oldCall.payload.item.panelVisible, true);

  const missing = await call('codex_skill_set', {
    project: 'p', name: 'cloudflare', requestId: 'missing-1',
  });
  assert.match(missing.error, /请指定助手可用或技能面板显示/);
});
