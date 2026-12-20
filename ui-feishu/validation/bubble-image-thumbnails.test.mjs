import test from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const { build } = require('esbuild');
globalThis.window = { location: { search: '' } };
const bundle = await build({
  stdin: {
    contents: `export { ContentRenderer } from './shared/features/conversations/rendering/ContentRenderer';
      export { createElement } from 'react'; export { renderToStaticMarkup } from 'react-dom/server';`,
    resolveDir: new URL('..', import.meta.url).pathname,
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  loader: { '.css': 'empty', '.module.css': 'empty' },
});
const loaded = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(loaded, loaded.exports, require);
const { ContentRenderer, createElement, renderToStaticMarkup } = loaded.exports;

test('image deliveries share thumbnails while ordinary files retain download actions', () => {
  const html = renderToStaticMarkup(createElement(ContentRenderer, {
    threadId: 'thread-A',
    message: {
      id: 'message-images', role: 'assistant', text: '',
      blocks: [
        { id: 'text', type: 'markdown', text: '图片如下：' },
        { id: 'one', type: 'file', source: '/api/media/one', file: { id: 'one', name: 'edited-1.png', mimeType: 'image/png', url: '/api/media/one', width: 1024, height: 1536 } },
        { id: 'two', type: 'file', source: '/api/media/two', file: { id: 'two', name: 'edited-2.png', mimeType: 'image/png', url: '/api/media/two', width: 1536, height: 1024 } },
        { id: 'pdf', type: 'file', source: '/api/media/pdf', file: { id: 'pdf', name: 'report.pdf', mimeType: 'application/pdf', url: '/api/media/pdf' } },
      ],
    },
  }));
  assert.match(html, /aria-label="查看大图：edited-1\.png"/);
  assert.match(html, /aria-label="查看大图：edited-2\.png"/);
  assert.doesNotMatch(html, /<(?:img|link)\b[^>]*\/api\/media\/|preview=1/);
  assert.doesNotMatch(html, /aria-label="下载 edited-|>edited-[12]\.png</);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(html, /aria-label="下载 report\.pdf"/);
});
