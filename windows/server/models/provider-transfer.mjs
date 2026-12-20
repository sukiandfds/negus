import { readRolloutHead } from "../conversations/rollout-file.mjs";
import fs from 'node:fs/promises';
import path from 'node:path';
import TOML from '@iarna/toml';
import { promisify } from 'node:util';
import { zstdCompress, zstdDecompress } from 'node:zlib';

const compress = promisify(zstdCompress);
const decompress = promisify(zstdDecompress);

const rolloutHome = (file) => {
  let directory = path.dirname(file);
  while (path.dirname(directory) !== directory && !['sessions', 'archived_sessions'].includes(path.basename(directory))) {
    directory = path.dirname(directory);
  }
  return ['sessions', 'archived_sessions'].includes(path.basename(directory)) ? path.dirname(directory) : null;
};

// Native resume trusts both rollout metadata and its persisted thread index.
export async function setTransferredProvider(file, sourceFile, threadId, modelProvider, targetThreadId = threadId, settings = {}) {
  if (path.resolve(file) === path.resolve(sourceFile) && targetThreadId === threadId && !settings.model) return;
  const home = rolloutHome(file);
  let nativeProvider = modelProvider;
  if (nativeProvider === 'current') {
    const config = await fs.readFile(path.join(home || '', 'config.toml'), 'utf8').catch(() => '');
    nativeProvider = TOML.parse(config).model_provider || 'openai';
  }
  const compressed = file.endsWith('.zst');
  const content = (compressed ? await decompress(await fs.readFile(file)) : await fs.readFile(file)).toString('utf8');
  const newline = content.indexOf('\n');
  const header = JSON.parse(newline < 0 ? content : content.slice(0, newline));
  if (header.type !== 'session_meta' || header.payload?.id !== threadId) throw Error('原对话记录校验失败，未切换配置');
  header.payload.id = targetThreadId;
  if (header.payload.session_id) header.payload.session_id = targetThreadId;
  header.payload.model_provider = nativeProvider;
  const entries = (newline < 0 ? '' : content.slice(newline)).split('\n').map(line => {
    if (!line) return { line, changed: false };
    const entry = JSON.parse(line);
    const applied = entry.type === 'event_msg' && entry.payload?.type === 'thread_settings_applied'
      ? entry.payload.thread_settings : null;
    if (applied && applied.model_provider_id !== nativeProvider) {
      applied.model_provider_id = nativeProvider;
      return { line, entry, settings: applied, changed: true };
    }
    return { line, entry, settings: applied, changed: false };
  });
  const latest = entries.findLast(entry => entry.settings);
  if (latest && settings.model) {
    latest.settings.model = settings.model;
    if (settings.reasoningEffort !== undefined) latest.settings.reasoning_effort = settings.reasoningEffort;
    if (latest.settings.collaboration_mode?.settings) {
      latest.settings.collaboration_mode.settings.model = settings.model;
      if (settings.reasoningEffort !== undefined) latest.settings.collaboration_mode.settings.reasoning_effort = settings.reasoningEffort;
    }
    latest.changed = true;
  }
  const tail = entries.map(entry => entry.changed ? JSON.stringify(entry.entry) : entry.line).join('\n');
  const temporary = `${file}.provider-${process.pid}`;
  const output = Buffer.from(JSON.stringify(header) + tail);
  await fs.writeFile(temporary, compressed ? await compress(output) : output, { mode: 0o600 });
  await fs.rename(temporary, file);
  if (!home) return;
  const databases = (await fs.readdir(home)).filter(name => /^state_\d+\.sqlite$/.test(name));
  if (!databases.length) return;
  const { DatabaseSync } = await import('node:sqlite');
  for (const name of databases) {
    const db = new DatabaseSync(path.join(home, name));
    try {
      db.exec('PRAGMA busy_timeout=5000');
      if (settings.bindCopiedPath && path.resolve(file) !== path.resolve(sourceFile)) {
        // This provider's index may still point to an archived copy of this ID.
        db.prepare('UPDATE threads SET model_provider=?, rollout_path=?, archived=0 WHERE id=?').run(nativeProvider, file, targetThreadId);
      } else db.prepare('UPDATE threads SET model_provider=? WHERE id=? AND rollout_path=?').run(nativeProvider, targetThreadId, file);
    } finally {
      db.close();
    }
  }
}

export async function removeTransferredThread(file, threadId) {
  const home = rolloutHome(file);
  if (!home) return;
  const databases = (await fs.readdir(home)).filter(name => /^state_\d+\.sqlite$/.test(name));
  if (!databases.length) return;
  const { DatabaseSync } = await import('node:sqlite');
  for (const name of databases) {
    const db = new DatabaseSync(path.join(home, name));
    try {
      db.exec('PRAGMA busy_timeout=5000');
      db.prepare('DELETE FROM threads WHERE id=? AND rollout_path=?').run(threadId, file);
    } finally {
      db.close();
    }
  }
}

export async function prepareResumeFile(home, info, ancestors = new Set(), { threadId = "" } = {}) {
  const basename = path.basename(info.path);
  const date = /^rollout-(\d{4})-(\d{2})-(\d{2})T/u.exec(basename);
  if (!date || !path.isAbsolute(info.path)) throw new Error('原会话记录位置无效');
  const targetBasename = threadId
    ? basename.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu, threadId)
    : basename;
  const destination = path.join(home, 'sessions', date[1], date[2], date[3], targetBasename);
  const generated = [];
  const temporaryFiles = [];
  try {
    if (path.resolve(destination).toLowerCase() !== path.resolve(info.path).toLowerCase()) {
      if (ancestors.has(info.path)) throw new Error('对话来源记录存在循环，未切换配置');
      ancestors.add(info.path);
      const header = JSON.parse(await readRolloutHead(info.path));
      const parentId = header.type === 'session_meta' ? header.payload?.forked_from_id : null;
      if (parentId) {
        if (!/^[a-f0-9-]{36}$/i.test(parentId)) throw new Error('对话来源编号无效，未切换配置');
        let parent;
        for (const pattern of [`**/rollout-*-${parentId}.jsonl`, `**/rollout-*-${parentId}*.jsonl.zst`]) {
          if (parent) break;
          for await (const file of fs.glob(pattern, { cwd: path.resolve(path.dirname(info.path), '../../..') })) {
            parent = path.resolve(path.dirname(info.path), '../../..', file); break;
          }
        }
        if (!parent) throw new Error('找不到分支来源对话记录，未切换配置');
        const parentInfo = await prepareResumeFile(home, { ...info, path: parent }, ancestors);
        generated.push(...(parentInfo.generatedPaths || []));
      }
      const existed = await fs.access(destination).then(() => true).catch(() => false);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      // Preserve the complete native rollout and its thread ID, not a text summary/new conversation.
      const temporary = `${destination}.resume-${process.pid}`;
      temporaryFiles.push(temporary);
      await fs.copyFile(info.path, temporary);
      await fs.rename(temporary, destination);
      temporaryFiles.pop();
      if (!existed) generated.push(destination);
    }
    return { ...info, path: destination, ...(generated.length ? { generatedPaths: [...new Set(generated)] } : {}) };
  } catch (error) {
    await Promise.all(temporaryFiles.map(file => fs.rm(file, { force: true }).catch(() => {})));
    await Promise.all(generated.map(file => fs.rm(file, { force: true }).catch(() => {})));
    throw error;
  }
}
