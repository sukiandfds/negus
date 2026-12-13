import { randomBytes } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { listenPrivateMcp } from './external-assistant/local.mjs';
import { isProjectScopedExecution } from './execution/execution-policy.mjs';
import { maxUploadBytes } from './media/attachment-limits.mjs';
import { plugins } from './plugins.mjs';

const serverName = 'negus_plugins';
const handleTtl = 60 * 60 * 1000;
let current;

export const chatPluginAttachment = (file, actor) => isProjectScopedExecution() ? null : current?.grant(file, actor);

export const chatPluginMcpArguments = () => current ? Object.entries({
  command: process.execPath,
  args: [fileURLToPath(new URL('./chat-plugin-stdio.mjs', import.meta.url)), current.socket],
  enabled: true,
  required: false,
}).flatMap(([key, value]) => ['-c', `mcp_servers.${serverName}.${key}=${JSON.stringify(value)}`]) : [];

export async function listenChatPluginMcp(root, media, usage) {
  const available = plugins.filter(plugin => plugin.chat);
  if (!available.length || !process.getuid) return;
  const directory = path.join(root, 'runtime/plugin-mcp');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const handles = new Map();
  const socketName = process.pid + '-plugin.sock';
  const workError = message => Object.assign(new Error(message), { publicWorkError: true });
  const expired = () => workError('此编号不对应本机可用的对话附件。请使用本次消息附带的文件编号。');
  const resolve = file => {
    const grant = handles.get(file);
    if (!grant || grant.until <= Date.now()) throw expired();
    const [entry] = media.resolveMany([grant.id]);
    if (entry?.signature !== grant.signature) throw workError('对话中的原图已失效，请重新发送原图。');
    return entry;
  };
  const grant = (file, actor) => {
    const [entry] = media.resolveMany([file.id]);
    if (!entry || !entry.mimeType.startsWith('image/') || !entry.signature || entry.path !== file.path) return null;
    const now = Date.now();
    for (const [key, value] of handles) {
      if (value.until > now) break;
      handles.delete(key);
    }
    if (handles.size >= 1024) handles.delete(handles.keys().next().value);
    const key = randomBytes(16).toString('hex');
    handles.set(key, { id: entry.id, signature: entry.signature, actor, until: now + handleTtl });
    return key;
  };
  const deps = {
    async readAttachment(file) {
      const entry = resolve(file);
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
  const close = await listenPrivateMcp(directory, socketName, () => {
    const server = new McpServer({ name: 'negus-plugins', version: '1.0.0' });
    const register = (name, description, schema, run) => server.registerTool(name, {
      description, inputSchema: z.strictObject(schema),
    }, async args => {
      let finish;
      try {
        resolve(args.file);
        finish = usage?.start({ source: 'mcp', actor: handles.get(args.file).actor, feature: name });
        const result = await run(args, null, [], { checkGrant: () => resolve(args.file) });
        finish?.('completed', 200);
        return {
          structuredContent: result,
          content: [{ type: 'text', text: JSON.stringify(result) }],
        };
      } catch (error) {
        finish?.('failed');
        if (!error.publicWorkError) console.warn('[chat plugin]', name, error.code || error.name);
        return {
          isError: true, content: [{ type: 'text', text: error.publicWorkError
            ? error.message : '本机插件处理失败，请重试；若再次失败，请查看 Negus 后端日志。' }],
        };
      }
    });
    for (const plugin of available) {
      try {
        plugin.register({ chat: true, register, workError, deps, id: z.string().regex(/^[a-f0-9]{32}$/u) });
      } catch (error) {
        console.warn('[chat plugin MCP] 注册失败', plugin.id, error.message);
      }
    }
    return server;
  });
  if (!close) return;
  const state = { grant, socket: path.join(directory, socketName) };
  current = state;
  return () => {
    if (current === state) current = undefined;
    handles.clear();
    close();
  };
}
