import test from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const { build } = require('esbuild');
globalThis.window = { location: { search: '' }, localStorage: { getItem: () => null } };
const bundle = await build({
  stdin: { contents: `export { FollowUpQueue } from './shared/features/conversations/components/FollowUpQueue';
    export { createElement } from 'react'; export { renderToStaticMarkup } from 'react-dom/server';`,
    resolveDir: new URL('..', import.meta.url).pathname, loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', write: false, loader: { '.css': 'empty', '.module.css': 'empty' },
});
const loaded = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(loaded, loaded.exports, require);
const { FollowUpQueue, createElement, renderToStaticMarkup } = loaded.exports;

test('queued message actions do not display or compare model names', () => {
  const noop = async () => true;
  const item = { id: 'q1', threadId: 'thread', submissionId: 'q1', text: '继续处理',
    attachments: [], attachmentIds: [], state: 'pending', error: '', createdAt: '2026-12-18T00:00:00Z',
    updatedAt: '2026-12-18T00:00:00Z', position: 0,
    modelSettings: { model: 'ccswitch_9020dc9b-e2ff-43e7-92a8-007b424d6508::deepseek-flash', reasoningEffort: 'high' } };
  const props = { items: [item], busy: false, error: '', runningModel: 'ccswitch_vip-1790618576587::gpt-6.2-sol',
    onEdit: noop, onRemove: noop, onMove: noop, onRetry: noop, onSendNow: noop };
  const html = renderToStaticMarkup(createElement(FollowUpQueue, props));
  assert.match(html, /aria-label="直接发送"/);
  assert.doesNotMatch(html, /直接发送用|等候发送用|插入当前轮次|GPT-6\.2|Deepseek/i);
  const compacting = renderToStaticMarkup(createElement(FollowUpQueue, { ...props, compacting: true }));
  assert.match(compacting, /aria-label="正在压缩，结束后发送"/);
});
