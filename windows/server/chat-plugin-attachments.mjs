import { randomBytes } from 'node:crypto';
import { open } from 'node:fs/promises';
import { isProjectScopedExecution } from './execution/execution-policy.mjs';
import { maxUploadBytes } from './media/attachment-limits.mjs';

const handleTtl = 60 * 60 * 1000;
let current;

export const chatPluginAttachment = (file, actor) => isProjectScopedExecution() ? null : current?.grant(file, actor);

export function createChatPluginAttachments(media) {
  const handles = new Map();
  const workError = message => Object.assign(new Error(message), { publicWorkError: true });
  const expired = () => workError('此编号不对应本机可用的对话附件。请使用本次消息附带的文件编号。');
  const resolve = (file, actor) => {
    const grant = handles.get(file);
    if (!grant || grant.actor !== actor || grant.until <= Date.now()) throw expired();
    const [entry] = media.resolveMany([grant.id]);
    if (entry?.signature !== grant.signature) throw workError('对话中的原图已失效，请重新发送原图。');
    return entry;
  };
  const grant = (file, actor, key = randomBytes(16).toString('hex')) => {
    const [entry] = media.resolveMany([file.id]);
    if (!entry || !entry.mimeType.startsWith('image/') || !entry.signature || entry.path !== file.path) return null;
    const now = Date.now();
    for (const [key, value] of handles) {
      if (value.until > now) break;
      handles.delete(key);
    }
    if (handles.size >= 1024) handles.delete(handles.keys().next().value);
    handles.set(key, { id: entry.id, path: entry.path, signature: entry.signature, actor, until: now + handleTtl });
    return key;
  };
  const deps = {
    async readAttachment(file, actor) {
      const entry = resolve(file, actor);
      const handle = await open(entry.path, 'r').catch(() => {
        throw workError('对话中的原图已失效，请重新发送原图。');
      });
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || `${stat.size}:${stat.mtimeMs}` !== entry.signature)
          throw workError('对话中的原图已变更，请重新发送原图。');
        if (stat.size > maxUploadBytes) throw workError('原图超过 20 MiB，请发送较小的图片。');
        const bytes = await handle.readFile();
        if ((await handle.stat()).ctimeMs !== stat.ctimeMs)
          throw workError('处理时原图已变更，请重新发送原图。');
        return { name: entry.name, bytes };
      } finally {
        await handle.close();
      }
    },
    async saveFile(_scope, bytes, name, mimeType) {
      const entry = await media.store(bytes, { name, mimeType });
      return { file: entry.id, name: entry.name, url: entry.url, mimeType: entry.mimeType };
    },
  };
  const state = {
    grant,
    grantOutput(entry, actor) {
      const [file] = media.resolveMany([entry.id]);
      return file && grant(file, actor, actor + ':' + file.id) ? file.id : null;
    },
    outputKey(file, actor) {
      const key = actor + ':' + file;
      return handles.has(key) ? key : null;
    },
    outputPath(reference, actor, allowLocalPath) {
      const output = state.outputKey(reference, actor);
      if (output) return resolve(output, actor).path;
      if (allowLocalPath) return reference;
      for (const [key, entry] of handles) {
        if (entry.actor === actor && entry.path === reference)
          return resolve(key, actor).path;
      }
      throw workError('请使用当前任务生成的图片编号作为参考图或蒙版。');
    },
    ...deps,
    checkAttachment: resolve,
    close() {
      if (current === state) current = undefined;
      handles.clear();
    },
  };
  current = state;
  return state;
}
