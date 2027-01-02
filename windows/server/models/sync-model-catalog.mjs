import { providerHints } from './model-capabilities.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolveCodexCommand } from '../execution/app-server-client.mjs';
import { prepareCatalogModel } from './model-catalog.mjs';

const run = promisify(execFile);

const official = 'https://raw.githubusercontent.com/openai/codex/main/codex-rs/models-manager/models.json';
const debugModels = async args => {
  const { command, prefixArgs } = resolveCodexCommand();
  const { stdout } = await run(command, [...prefixArgs, ...args], { timeout: 10000, maxBuffer: 10485760 });
  return JSON.parse(stdout).models;
};

const compatibleMetadata = (source, local) => {
  // Use only the installed client's schema, not another model's list of allowed efforts.
  const template = local.find(entry => entry.slug === source.slug)
    ?? local.find(entry => entry.supported_reasoning_levels?.length && entry.base_instructions);
  if (!template || !Number.isSafeInteger(source.context_window) || source.context_window <= 0) return;
  const levels = providerHints(source).supportedReasoningEfforts.map(({ reasoningEffort }) =>
    ({ effort: reasoningEffort, description: reasoningEffort }));
  if (!levels.some(level => level.effort === source.default_reasoning_level)) return;
  return { ...template, slug: source.slug, display_name: source.slug, description: source.slug,
    context_window: source.context_window, max_context_window: source.max_context_window ?? source.context_window,
    auto_compact_token_limit: source.auto_compact_token_limit ?? null,
    default_reasoning_level: source.default_reasoning_level, supported_reasoning_levels: levels,
    input_modalities: source.input_modalities ?? template.input_modalities };
};

// Multiple channels may report the same new model during one refresh.
const cached = loader => {
  let pending, until = 0;
  return () => {
    if (!pending || Date.now() >= until) {
      until = Date.now() + 300000;
      pending = loader().catch(error => { until = Date.now() + 30000; throw error; });
    }
    return pending;
  };
};
const readBundled = cached(() => debugModels(['debug', 'models', '--bundled']));
const readOfficial = cached(() => fetch(official, { redirect: 'error', signal: AbortSignal.timeout(8000) }).then(response => {
    if (!response.ok) throw new Error(`Codex 目录 HTTP ${response.status}`);
    return response.json();
  }));
let queue = Promise.resolve();
export function syncModelCatalog(ids, {
  file = path.join(os.homedir(), '.codex', 'negus-models.json'), debug = debugModels,
  fetchCatalog = readOfficial,
} = {}) {
  const update = queue.then(async () => {
    const original = await fs.readFile(file, 'utf8');
    const catalog = JSON.parse(original);
    const missing = [...new Set(ids)].filter(id => !catalog.models.some(entry => entry.slug === id));
    if (!missing.length) return [];
    const bundled = debug === debugModels ? await readBundled() : await debug(['debug', 'models', '--bundled']);
    let upstream = [];
    if (missing.some(id => !bundled.some(entry => entry.slug === id))) {
      try { upstream = (await fetchCatalog()).models ?? []; }
      catch (error) { console.warn('Codex 官方目录暂不可用，保留本机目录', error.name); }
    }
    const added = [];
    for (const id of missing) {
      const native = bundled.find(entry => entry.slug === id);
      const source = upstream.find(entry => entry.slug === id);
      const model = native ? structuredClone(native) : (source && compatibleMetadata(source, bundled));
      if (!model) continue;
      catalog.models.push(prepareCatalogModel(model));
      added.push(id);
    }
    if (!added.length) return [];
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(catalog), { mode: 0o600, flag: 'wx' });
      const loaded = await debug(['-c', `model_catalog_json=${JSON.stringify(temporary)}`, 'debug', 'models']);
      if (!added.every(id => loaded.some(entry => entry.slug === id))) throw new Error('Codex 未加载新增模型');
      if (await fs.readFile(file, 'utf8') !== original) throw new Error('目录已变更，请重新刷新');
      await fs.rename(temporary, file);
      return added;
    } finally { await fs.rm(temporary, { force: true }); }
  });
  queue = update.catch(() => {});
  return update;
}
