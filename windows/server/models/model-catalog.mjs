import { isReasoningEffort } from './reasoning-efforts.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import TOML from '@iarna/toml';
import { zstdDecompressSync } from 'node:zlib';

export const neutralModelInstructions = text => text?.replace(/^You are Codex, (?:an agent|a coding agent) based on GPT-[\w.-]+\.(?=\s|$)/u, 'You are a coding assistant.');

const sharedModelCatalogFile = () => {
  const home = path.join(os.homedir(), '.codex');
  const negusCatalog = path.join(home, 'negus-models.json');
  if (fs.existsSync(negusCatalog)) return negusCatalog;
  let config;
  try { config = TOML.parse(fs.readFileSync(path.join(home, 'config.toml'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
  const catalog = config.model_catalog_json;
  return catalog && fs.existsSync(catalog) ? catalog : '';
};

export const sharedModelCatalogArguments = () => {
  const catalog = sharedModelCatalogFile();
  return catalog ? ['-c', `model_catalog_json=${JSON.stringify(catalog)}`] : [];
};

const modelSlug = model => String(model || '').split('::').at(-1);
let cachedCatalog;
function catalogEntry(model) {
  try {
    const file = sharedModelCatalogFile();
    if (!file) return;
    const { mtimeMs } = fs.statSync(file);
    if (cachedCatalog?.file !== file || cachedCatalog.mtimeMs !== mtimeMs) {
      const { models } = JSON.parse(fs.readFileSync(file, 'utf8'));
      cachedCatalog = { file, mtimeMs, entries: new Map(models.map(entry => [entry.slug, entry])) };
    }
    return cachedCatalog.entries.get(modelSlug(model));
  } catch {
    // A missing or unreadable catalog must not prevent opening saved conversations.
    return undefined;
  }
}

export function catalogDefaultEffort(model) {
  const entry = catalogEntry(model);
  const value = entry?.default_reasoning_level;
  return value && isReasoningEffort(value) && Array.isArray(entry.supported_reasoning_levels)
    && entry.supported_reasoning_levels.some(level => level?.effort === value) ? value : '';
}

export function catalogReasoningEfforts(model) {
  const entry = catalogEntry(model);
  if (Array.isArray(entry?.supportedReasoningEfforts)) return structuredClone(entry.supportedReasoningEfforts);
  if (Array.isArray(entry?.supported_reasoning_levels)) {
    return entry.supported_reasoning_levels.filter(level => level?.effort)
      .map(({ effort, description }) => ({ reasoningEffort: effort, description: description ?? '' }));
  }
}

let bundledModels;
export const verifiedContextWindow = model => {
  let entry = catalogEntry(model);
  if (!Number.isFinite(entry?.context_window) || entry.context_window <= 0) {
    bundledModels ??= JSON.parse(fs.readFileSync(new URL('./deepseek-models.json', import.meta.url), 'utf8')).models;
    entry = bundledModels.find(item => item.slug === modelSlug(model));
  }
  if (!entry) return null;
  const percent = entry.effective_context_window_percent;
  return Number.isFinite(percent) ? Math.floor(entry.context_window * percent / 100) : entry.context_window;
};

export const neutralThreadInstructions = async file => {
  if (!file) return {};
  if (file.endsWith('.zst')) {
    const entry = JSON.parse(zstdDecompressSync(await fs.promises.readFile(file)).toString('utf8').split('\n')[0]);
    const original = entry.payload?.base_instructions?.text;
    const text = neutralModelInstructions(original);
    return text !== original ? { baseInstructions: text } : {};
  }
  const handle = await fs.promises.open(file, 'r').catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!handle) return {};
  try {
    for await (const line of handle.readLines()) {
      const entry = JSON.parse(line);
      if (entry.type !== 'session_meta') return {};
      const original = entry.payload?.base_instructions?.text;
      const text = neutralModelInstructions(original);
      return text !== original ? { baseInstructions: text } : {};
    }
    return {};
  } finally { await handle.close(); }
};

// FEAT-001: every ordinary/employee/task client shares old-thread identity cleanup.
export async function requestWithNeutralIdentity(method, params, send, cleaned = new Set()) {
  if (params.baseInstructions) params = { ...params, baseInstructions: neutralModelInstructions(params.baseInstructions) };
  const resumeCurrent = async (method, params) => {
    try { return await send(method, params); }
    catch (error) {
      // Native resume by ID can resolve an old compressed index for a live thread.
      if (method !== 'thread/resume' || params.path || !/^cannot resume running thread .* with stale path:.*active `/su.test(String(error.message))) throw error;
      const { thread } = await send('thread/read', { threadId: params.threadId, includeTurns: false });
      if (thread?.id !== params.threadId || !thread.path || !path.isAbsolute(thread.path)) throw error;
      return send(method, { ...params, path: thread.path });
    }
  };
  const result = await resumeCurrent(method, params);
  if (!['thread/resume', 'thread/fork'].includes(method) || params.baseInstructions || cleaned.has(result?.thread?.id)) return result;
  const neutral = await neutralThreadInstructions(result?.thread?.path);
  if (!neutral.baseInstructions) { cleaned.add(result?.thread?.id); return result; }
  // The first resume has established native ownership; do not reapply its archived path.
  const { path: previousPath, ...byId } = method === 'thread/resume' ? params : {};
  const resumed = await resumeCurrent('thread/resume', { ...byId,
    threadId: result.thread.id, persistExtendedHistory: true, ...neutral });
  cleaned.add(result.thread.id);
  return resumed;
}
