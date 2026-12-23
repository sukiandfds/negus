import { createRequire } from 'node:module';
import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer, mergeConfig } from 'vite';

// The one place that finds the browser and serves the page source, for every script in this folder.
const require = createRequire(import.meta.url);
const loadPlaywright = () => {
  if (process.env.PLAYWRIGHT_PATH) return require(process.env.PLAYWRIGHT_PATH);
  // Codex on a Mac ships Playwright outside the project.
  const bundled = homedir() + '/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
  return require(existsSync(bundled) ? bundled : 'playwright');
};
const executablePath = [process.env.CHROME_PATH, process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => file && existsSync(file));

export const launchBrowser = () => loadPlaywright().chromium.launch({ headless: true, executablePath });

// Serves the current source on a free port. API calls are left to the script.
export const serveUi = async (options = {}) => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const cache = `node_modules/.vite-validation-${process.pid}`, cacheDir = root + cache;
  const vite = await createServer(mergeConfig({
    root, cacheDir, configFile: false, logLevel: 'error',
    esbuild: { jsx: 'automatic' },
    define: { __APP_BUILD_ID__: '"validation"', __PLUGINS__: '[]' },
    resolve: { dedupe: ['react', 'react-dom'] },
    optimizeDeps: { entries: ['index.html', 'validation/*.html'], include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react'] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    // An open, silent event stream, as when nothing happens on the service.
    plugins: [{ name: 'quiet-events', configureServer(server) {
      server.middlewares.use('/events', (_request, response) => {
        response.writeHead(200, { 'Content-Type': 'text/event-stream' }).flushHeaders();
      });
    } }],
  }, options));
  process.once('exit', () => rmSync(cacheDir, { recursive: true, force: true }));
  const { close } = vite;
  vite.close = () => { vite.httpServer.closeAllConnections(); return close(); };
  await vite.listen();
  vite.origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  vite.depsPath = `/${cache}/deps/`;
  // Compile the app now, so that no script spends its page timeout on the first compile.
  const compiled = new Set();
  const compile = async url => {
    if (compiled.has(url)) return;
    compiled.add(url);
    await vite.transformRequest(url);
    const module = await vite.moduleGraph.getModuleByUrl(url);
    await Promise.all([...module?.importedModules || []].filter(item => !item.url.includes('/node_modules/')).map(item => compile(item.url)));
  };
  await compile('/src/main.tsx');
  return vite;
};

// What an API call returns when a script has no answer of its own.
export const defaultReply = url => {
  if (url.pathname === '/api/desktop/workspace') return { revision: 0, value: url.searchParams.get('key') === 'origins' ? ['user', 'employee', 'assistant'] : [] };
  if (url.pathname === '/api/model-defaults') return { providerId: '', model: '', effort: '', archivedProviderIds: [] };
  if (url.pathname === '/api/group/rooms') return { rooms: [] };
  return {};
};
