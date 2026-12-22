import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { neutralModelInstructions, neutralThreadInstructions } from '../server/models/model-catalog.mjs';
import { syncModelCatalog } from '../server/models/sync-model-catalog.mjs';

test('catalog refresh adds only requested compatible metadata after native validation', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-refresh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'catalog.json');
  const original = { models: [{ slug: 'custom' }] };
  await fs.writeFile(file, JSON.stringify(original));
  const local = { slug: 'gpt-6.2-astra', input_modalities: ['text'], base_instructions: 'local',
    supported_reasoning_levels: [{ effort: 'low' }] };
  const id = 'gpt-6.3-astra';
  const options = { file, fetchCatalog: async () => ({ models: [{ ...local, slug: id, context_window: 272000,
    base_instructions: 'external', default_reasoning_level: 'low' }] }),
    debug: async args => args.includes('--bundled') ? [local] : [] };
  await assert.rejects(syncModelCatalog([id], options), /未加载/);
  assert.deepEqual(JSON.parse(await fs.readFile(file)), original);
  options.debug = async args => args.includes('--bundled') ? [local] : [{ slug: id }];
  assert.deepEqual(await Promise.all([syncModelCatalog([id], options), syncModelCatalog([id], options)]), [[id], []]);
  const { models } = JSON.parse(await fs.readFile(file));
  assert.deepEqual(models.map(model => model.slug), ['custom', id]);
  assert.equal(models[1].base_instructions, 'local');
  assert.equal(models[1].context_window, 272000);
});

test('remove fixed identity without changing the rest of existing work instructions', () => {
  assert.equal(neutralModelInstructions('You are Codex, an agent based on GPT-6.\nKeep my tools and rules.'), 'You are a coding assistant.\nKeep my tools and rules.');
  assert.equal(neutralModelInstructions('You are Codex, a coding agent based on GPT-5. Keep rules.'), 'You are a coding assistant. Keep rules.');
  assert.equal(neutralModelInstructions('Custom employee instructions'), 'Custom employee instructions');
});

test('resumed conversation overrides only a fixed identity and never rewrites history', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-neutral-'));
  const file = path.join(root, 'rollout.jsonl');
  const content = JSON.stringify({ type: 'session_meta', payload: { base_instructions: { text: 'You are Codex, an agent based on GPT-6.\nPreserve this.' } } }) + '\n';
  try {
    await fs.writeFile(file, content);
    assert.deepEqual(await neutralThreadInstructions(file), { baseInstructions: 'You are a coding assistant.\nPreserve this.' });
    assert.equal(await fs.readFile(file, 'utf8'), content);
    assert.deepEqual(await neutralThreadInstructions(path.join(root, 'missing')), {});
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('shared DeepSeek metadata has official context, modality and effort values without identity prompts', async () => {
  const { models } = JSON.parse(await fs.readFile(new URL('../server/models/deepseek-models.json', import.meta.url), 'utf8'));
  assert.deepEqual(models.map(({ slug, context_window, supported_reasoning_levels, input_modalities }) =>
    [slug, context_window, supported_reasoning_levels.map(item => item.effort), input_modalities]), [
    ['deepseek-flash', 1048576, ['low', 'high', 'max'], ['text', 'image']],
    ['deepseek-v4-pro', 1048576, ['low', 'high', 'max'], ['text']],
    ['deepseek-v4.1-flash-1214', 1000000, ['none', 'low', 'high', 'max'], ['text']],
  ]);
  for (const model of models) assert.equal(model.base_instructions, undefined);
});

test('decimal model names and every shared resume/fork path lose only fixed identity', async () => {
  const { requestWithNeutralIdentity } = await import('../server/models/model-catalog.mjs');
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'negus-identity-')), 'rollout.jsonl');
  const original = 'You are Codex, an agent based on GPT-6.1. Keep employee duties.';
  await fs.writeFile(file, JSON.stringify({type:'session_meta',payload:{base_instructions:{text:original}}})+'\n');
  try {
    for (const method of ['thread/resume', 'thread/fork']) {
      const calls = [], cleaned = new Set();
      const send = async (method, params) => { calls.push({method,params}); return {thread:{id:'employee',path:file}}; };
      await requestWithNeutralIdentity(method, {threadId:'employee', path: file + '.zst'}, send, cleaned);
      assert.equal(calls[1].params.path, undefined, 'cleanup must resume the already loaded ID');
      assert.equal(calls[1].params.baseInstructions, 'You are a coding assistant. Keep employee duties.');
      await requestWithNeutralIdentity('thread/resume', {threadId:'employee'}, send, cleaned);
      assert.equal(calls.length, 3, 'no duplicate cleanup during subsequent sends');
    }
    assert.equal(JSON.parse(await fs.readFile(file,'utf8')).payload.base_instructions.text,original);
  } finally { await fs.rm(path.dirname(file),{recursive:true,force:true}); }
});

test('DeepSeek effective context follows official capacity and native 95 percent budget', async t => {
  const { verifiedContextWindow, sharedModelCatalogArguments } = await import('../server/models/model-catalog.mjs');
  assert.equal(verifiedContextWindow('ccswitch_deepseek::deepseek-flash'), 996147);
  assert.equal(verifiedContextWindow('deepseek-v4-pro'), 996147);
  assert.equal(verifiedContextWindow('unknown'), null);
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-catalog-home-'));
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  try {
    process.env.HOME = process.env.USERPROFILE = home;
    assert.deepEqual(await sharedModelCatalogArguments(home), []);
    const codexHome = path.join(home, '.codex');
    const catalog = path.join(codexHome, 'negus-models.json');
    await fs.mkdir(codexHome, { recursive: true });
    await fs.writeFile(path.join(codexHome, 'config.toml'), '');
    const original = JSON.stringify({ models: [{ slug: 'gpt', tool_mode: 'code_mode_only', supports_search_tool: true, shell_type: 'unified_exec' }, { slug: 'deepseek', shell_type: 'shell_command' }] });
    await fs.writeFile(catalog, original);
    const copy = path.join(home, 'runtime', 'negus-models.json');
    const writes = t.mock.method(fs, 'rename');
    const start = () => Promise.all(Array.from({ length: 16 }, () => sharedModelCatalogArguments(home)));
    for (const args of await start()) assert.deepEqual(args, ['-c', `model_catalog_json=${JSON.stringify(copy)}`]);
    assert.equal(await fs.readFile(catalog, 'utf8'), original);
    assert.deepEqual(JSON.parse(await fs.readFile(copy, 'utf8')).models, JSON.parse(original).models.map(model =>
      ({ ...model, tool_mode: null, supports_search_tool: false })));
    await start();
    assert.equal(writes.mock.callCount(), 1);
    await fs.writeFile(catalog, '{"models":[]}');
    await start();
    assert.equal(writes.mock.callCount(), 2);
    assert.deepEqual(JSON.parse(await fs.readFile(copy)), {models:[]});
  } finally {
    for (const [key, value] of Object.entries(saved)) value === undefined ? delete process.env[key] : process.env[key] = value;
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('Muse native resume by ID resolves the live rollout instead of stale compressed index', async t => {
  const { requestWithNeutralIdentity } = await import('../server/models/model-catalog.mjs');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-native-resume-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const current = path.join(root, 'rollout.jsonl');
  await fs.writeFile(current, JSON.stringify({type:'session_meta',payload:{}})+'\n');
  const threadId = 'b4907209-6fe8-4701-b2cd-b8765e904327';
  const thread = { id: threadId, path: current, cwd: root };
  const calls = [];
  const send = async (method, params) => {
    calls.push({method,params});
    if (method === 'thread/resume' && !params.path) throw Error(`cannot resume running thread ${threadId} with stale path: requested \`${current}.zst\`, active \`${current}\``);
    if (method === 'thread/resume') assert.equal(params.path, current);
    return { thread };
  };
  assert.equal((await requestWithNeutralIdentity('thread/resume', { threadId }, send)).thread.id, threadId);
  assert.deepEqual(calls.map(c=>c.method), ['thread/resume','thread/read','thread/resume']);
});
