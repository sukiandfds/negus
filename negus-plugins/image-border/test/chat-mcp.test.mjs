import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
import { createChatPluginAttachments } from '../../../windows/server/chat-plugin-attachments.mjs';
import { externalRoutes } from '../../../windows/server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../../../windows/server/external-assistant/runtime-mcp.mjs';
import { inputFromAttachments } from '../../../windows/server/conversations/attachment-input.mjs';
import { dedupeAssistantMediaMessages, messageFromThreadItem } from '../../../windows/server/conversations/content-blocks.mjs';
import { executionParams, withProjectAccess } from '../../../windows/server/execution/execution-policy.mjs';
import { createMediaService } from '../../../windows/server/media/media-service.mjs';
import { createMediaRoutes } from '../../../windows/server/media/routes.mjs';

test('普通对话在本机复用一份上传，通过 MCP 返回可预览、下载的白边成品', async t => {
  const root = await mkdtemp('/tmp/negus-border-');
  t.after(() => rm(root, { recursive: true, force: true }));
  const uploadRoot = path.join(root, 'runtime/uploads');
  const media = createMediaService({ uploadRoot });
  const attempts = [];
  const chatPluginAttachments = createChatPluginAttachments(media);
  t.after(() => chatPluginAttachments.close());
  const ext = externalRoutes({
    projectRoot: root, media, chatPluginAttachments, directory: {list: async () => ({projects: []})}, conversations: {},
    usage: { start(operation) { return state => attempts.push({ ...operation, state }); } },
  });
  const runtime = await listenRuntimeMcp(ext.runtimeServer);
  t.after(() => runtime.close());
  const settings = runtime.config('ordinary', () => ({
    actor: 'Negus 助手', pluginActor: 'negus-assistant', nativeTools: true, level: 'read', projects: [],
  }))['mcp_servers.negus'];
  const client = new Client({ name: 'chat-border-regression', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(settings.url), { requestInit: { headers: settings.http_headers } }));
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  assert.equal(tools.filter(name => name === 'image_border').length, 1);
  assert.ok(tools.includes('project_list'));

  const original = await sharp({ create: { width: 24, height: 36, channels: 3, background: '#0088ee' } }).png().toBuffer();
  const upload = await media.upload([original], { name: 'photo.png', mimeType: 'image/png' });
  const attachments = media.resolveMany([upload.id]);
  const request = '请给这张照片加白边';
  const input = await inputFromAttachments(request, attachments, { pluginActor: 'negus-assistant' });
  const file = input[0].text.match(/file=([a-f0-9]{32})/u)?.[1];
  assert.ok(file);
  const user = messageFromThreadItem({ type: 'userMessage', content: input }, media.register);
  assert.equal(user.text, request);
  assert(!JSON.stringify(user).includes(file));
  assert.equal(user.blocks.filter(block => block.type === 'image').length, 1);
  await withProjectAccess(root, async () => {
    assert.equal(executionParams('thread/resume', {config:{'mcp_servers.negus':settings}}).config['mcp_servers.negus'].enabled, false);
    const externalInput = await inputFromAttachments(request, attachments, { pluginActor: 'negus-assistant' });
    assert.equal(externalInput[0].text, request);
  });
  const call = file => client.callTool({ name: 'image_border', arguments: { file, format: 'png', optimize: false, high: 0, midHigh: 0 } });
  assert.equal((await call(upload.id)).isError, true);
  const result = await call(file);
  assert(!result.isError, result.content[0]?.text);
  assert.ok(attempts.some(({ actor, feature, state }) => actor === 'Negus 助手' && feature === 'image_border' && state === 'completed'));
  assert.equal((await readdir(uploadRoot)).length, 2);
  const toolItem = { id: 'border-call', type: 'mcpToolCall', server: 'negus', tool: 'image_border', status: 'completed', result };
  const message = messageFromThreadItem(toolItem, media.register);
  assert.equal(message.role, 'assistant');
  assert.equal(message.blocks.length, 1);
  const [image] = message.blocks;
  assert.equal(image.type, 'image');
  assert.equal(image.file.id, result.structuredContent.file);
  assert.equal(dedupeAssistantMediaMessages([message, message]).length, 1);

  // Use the same media routes and query parameters as the chat image viewer.
  // Reload the media registry first to check download after a server restart.
  const restored = createMediaService({ uploadRoot });
  await restored.restoreUploads();
  const routes = createMediaRoutes(restored);
  const http = createServer((req, res) => { void routes(req, res, new URL(req.url, 'http://localhost')); });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  t.after(() => new Promise(resolve => http.close(resolve)));
  const url = 'http://127.0.0.1:' + http.address().port + image.source;
  const preview = await fetch(url + '&preview=display');
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).format, 'webp');
  const download = await fetch(url + '&download=1');
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment/u);
  const { data, info } = await sharp(Buffer.from(await download.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [1040, 1581]);
  assert.deepEqual([...data.subarray(0, 3)], [255, 255, 255]);
  const center = 3 * (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2));
  assert.deepEqual([...data.subarray(center, center + 3)], [0, 136, 238]);
});
