import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from '../node_modules/vite/dist/node/index.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const vite = await createServer({
  configFile: false,
  root: new URL('..', import.meta.url).pathname,
  define: { __APP_BUILD_ID__: JSON.stringify('isolated-residency') },
  esbuild: { jsx: 'automatic' },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'] },
  server: { host: '127.0.0.1', port: 0, fs: { allow: [process.cwd()] } },
});
await vite.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => {
    window.EventSource = class { constructor() { setTimeout(() => this.onopen?.(), 0); } close() {} };
  });
  const cwd = '/test/isolated', at = '2026-11-29T12:00:00Z';
  const sessions = Object.entries({ user: '用户对话', child: '后台对话', native: '原生线程', unknown: '历史对话' }).map(([threadId, title]) => ({
    threadId, title, cwd, source: 'codex', updatedAt: at,
    ...(threadId === 'user' ? { createdBy: 'user' } : threadId === 'child' ? { createdBy: 'assistant' } : {}),
    messageCount: 0, latestUser: '', latestAssistant: '',
  }));
  let loaded = ['user', 'child', 'native'];
  let phase = 'working';
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const active = phase === 'working';
    const status = { phase, active, threadId: 'user', turnId: 'turn-user', updatedAt: at };
    const data = url.pathname === '/api/thread-residency' ? { threadIds: loaded }
      : url.pathname === '/api/project' ? { name: '隔离项目', root: cwd, mode: 'interactive' }
      : url.pathname === '/api/project-directory' ? { projects: [{ id: 'p', root: cwd, conversations: sessions.map(s => ({ id: s.threadId, ...s, status: s.threadId === 'user' ? status : undefined })) }] }
      : url.pathname === '/api/sessions' ? sessions
      : url.pathname === '/api/session' ? { session: { ...(sessions.find(s => s.threadId === url.searchParams.get('threadId')) || sessions[0]), messages: [] },
        status: url.searchParams.get('threadId') === 'user' ? status : { phase: 'idle', active: false, turnId: '' }, queue: [], goal: null, input: null }
      : url.pathname === '/api/group/rooms' ? { rooms: [] } : {};
    return route.fulfill({ json: data });
  });
  await page.goto(new URL('?thread=unknown', vite.resolvedUrls.local[0]).href);
  const row = name => page.locator('.contact-row').filter({ has: page.getByText(name, { exact: true }) });
  const dot = name => row(name).locator('.avatar i');
  const unlit = async name => {
    await row(name).waitFor();
    await dot(name).waitFor({ state: 'detached' });
  };
  await dot('用户对话').waitFor();
  await dot('后台对话').waitFor();
  await dot('原生线程').waitFor();
  await unlit('历史对话');
  await row('用户对话').getByText('助手正在运行...').waitFor();
  assert.equal(await row('历史对话').getAttribute('class').then(value => value.includes('current')), true);
  assert.equal(await row('用户对话').getAttribute('class').then(value => value.includes('current')), false);

  const animation = name => dot(name).evaluate(el => getComputedStyle(el).animationName);
  assert.equal(await animation('用户对话'), 'avatar-pulse');
  assert.equal(await animation('后台对话'), 'none');
  phase = 'completed';
  const refresh = page.getByRole('button', { name: '刷新会话', exact: true });
  await refresh.click();
  await row('用户对话').getByText('助手正在运行...').waitFor({ state: 'detached' });
  assert.equal(await animation('用户对话'), 'none');

  await page.getByRole('button', { name: '后台', exact: true }).click();
  await dot('后台对话').waitFor();
  assert.equal(await row('用户对话').count(), 0);
  loaded = ['user', 'native'];
  await refresh.click();
  await unlit('后台对话');
  await page.getByRole('button', { name: '全部', exact: true }).click();
  await dot('用户对话').waitFor();
  await unlit('后台对话');
  await page.reload();
  await dot('用户对话').waitFor();
  await unlit('后台对话');
  assert.deepEqual(errors, []);
  console.log('PASS 未打开的用户、后台与 Codex 行；历史不亮；轮次完成摘要消失而驻留绿点保留；切筛选、刷新和重载后按名单亮灭。');
} finally {
  await browser?.close();
  await vite.close();
}
