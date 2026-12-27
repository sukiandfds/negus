import {createRequire} from 'node:module';
import {existsSync, realpathSync, writeFileSync} from 'node:fs';
import path from 'node:path';

const local = existsSync('node_modules/esbuild');
const require = createRequire(local ? import.meta.url : realpathSync('../ui-feishu/node_modules/vite/package.json'));
const {build} = require('esbuild');
const result = await build({
  entryPoints: ['src/main.jsx'], bundle: true, jsx: 'automatic', minify: true,
  write: false, outdir: 'dist', nodePaths: local ? [] : [path.resolve('../ui-feishu/node_modules')],
  define: {'process.env.NODE_ENV': '"production"'}
});
const code = kind => result.outputFiles.find(file => file.path.endsWith(kind)).text;
writeFileSync('index.html', `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Negus · 我的工作空间</title><style>${code('.css')}</style>
</head><body><div id="root"></div><script>${code('.js').replaceAll('</script','<\\/script')}</script></body></html>`);
