import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from 'vite';
import { nativeCodexRoutes } from '../../windows/server/execution/native-codex.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH
  || '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const defaults = ['social-link-notes', 'negus-image', 'idle-process-cleanup', 'skill-creator', 'skill-installer'];
const names = [...defaults, 'cloudflare', 'imagegen'];
const screenshotDir = process.env.SKILL_PANEL_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-skill-panel-ui-'));
const skills = names.map(name => ({ name, path: `/skills/${name}/SKILL.md`, enabled: true, description: `技能 ${name}` }));
const writes = [];
let failNextPost = false;
const fakeClient = {
  async request(method, params) {
    if (method === 'skills/list') return { data: [{ errors: [], skills: structuredClone(skills) }] };
    if (method === 'skills/config/write') {
      writes.push(params);
      skills.find(skill => skill.path === params.path).enabled = params.enabled;
      return { ok: true };
    }
    throw Error(method);
  },
};
const createRoute = () => nativeCodexRoutes({
  modelProviders: { getClient: async () => fakeClient },
  projectRoot,
});
let route = createRoute();
const uiRoot = new URL('..', import.meta.url).pathname;
const server = await createServer({
  root: uiRoot,
  configFile: false,
  esbuild: { jsx: 'automatic' },
  define: { __APP_BUILD_ID__: JSON.stringify('skill-panel-fixture'), __PLUGINS__: '[]' },
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [path.resolve(uiRoot, '..')] } },
  plugins: [{
    name: 'isolated-codex-skills',
    configureServer(vite) {
      vite.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url, 'http://localhost');
        if (url.pathname === '/api/models') {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify([
            { model: 'current::test-model', modelProviderId: 'current', providerDisplayName: '当前环境',
              displayName: '当前环境 · test-model', available: true },
            { model: 'ccswitch_other::other-model', modelProviderId: 'ccswitch_other', providerDisplayName: '其他环境',
              displayName: '其他环境 · other-model', available: true },
          ]));
          return;
        }
        if (url.pathname === '/api/feature-use') {
          response.setHeader('Content-Type', 'application/json');
          response.end('{"ok":true}');
          return;
        }
        if (url.pathname !== '/api/codex/skills') return next();
        if (request.method === 'POST' && failNextPost) {
          failNextPost = false;
          response.writeHead(503, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: '保存失败，请重试' }));
          return;
        }
        try {
          if (!await route(request, response, url)) {
            response.writeHead(404, { 'Content-Type': 'application/json' });
            response.end('{"error":"Not found"}');
          }
        } catch (error) {
          response.writeHead(error.statusCode || 500, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: error.message }));
        }
      });
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/fixture.html*', response => response.fulfill({
    contentType: 'text/html',
    body: '<div id="root"></div><script type="module" src="/validation/codex-skill-panel.fixture.tsx"></script>',
  }));
  const base = server.resolvedUrls.local[0];
  const load = async view => {
    await page.goto(`${base}fixture.html?view=${view}`);
  };
  const skillCommands = async () => {
    await page.getByRole('button', { name: '打开技能面板', exact: true }).click();
    const menu = page.getByRole('listbox', { name: '技能面板', exact: true });
    await menu.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('[role="listbox"] [role="option"] code')]
      .some(element => element.textContent === '$social-link-notes'));
    const commands = await menu.getByRole('option').locator('code').allTextContents();
    const background = await menu.evaluate(element => getComputedStyle(element).backgroundColor);
    const channels = background.match(/[\d.]+/g).map(Number);
    assert.ok(channels.length === 3 || channels[3] === 1, `技能面板背景应不透明：${background}`);
    return commands.filter(command => command.startsWith('$')).sort();
  };

  await load('composer');
  assert.deepEqual(await skillCommands(), defaults.map(name => `$${name}`).sort());

  await load('settings');
  await page.getByRole('heading', { name: '技能（7）' }).waitFor();
  if (screenshotDir) await page.screenshot({
    path: path.join(screenshotDir, 'desktop-settings.png'), fullPage: true,
  });
  for (const name of names) await page.getByText(name, { exact: true }).waitFor();
  assert.equal(await page.getByRole('switch', { name: / 助手可用$/u }).count(), 7);
  assert.equal(await page.getByRole('switch', { name: / 技能面板显示$/u }).count(), 7);
  const cloudPanel = page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true });
  const cloudAssistant = page.getByRole('switch', { name: 'cloudflare 助手可用', exact: true });
  assert.equal(await cloudPanel.isChecked(), false);
  assert.equal(await cloudAssistant.isChecked(), true);
  const box = await cloudPanel.boundingBox();
  assert.deepEqual([Math.round(box.width), Math.round(box.height)], [18, 18]);

  await cloudPanel.click();
  await page.locator('input[aria-label="cloudflare 技能面板显示"]:checked').waitFor();
  assert.equal(writes.length, 0);
  assert.equal(skills.find(skill => skill.name === 'cloudflare').enabled, true);

  route = createRoute();
  await page.reload();
  await page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true }).waitFor();
  assert.equal(await page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true }).isChecked(), true);
  await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/codex/skills') && response.url().includes('refresh=1')),
    page.getByRole('button', { name: '刷新', exact: true }).click(),
  ]);
  assert.equal(await page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true }).isChecked(), true);
  await Promise.all([
    page.waitForResponse(response => response.url().includes('provider=ccswitch_other')),
    page.getByLabel('Codex 环境', { exact: true }).selectOption('ccswitch_other'),
  ]);
  assert.equal(await page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true }).isChecked(), false);
  await Promise.all([
    page.waitForResponse(response => response.url().includes('provider=current')),
    page.getByLabel('Codex 环境', { exact: true }).selectOption('current'),
  ]);
  assert.equal(await page.getByRole('switch', { name: 'cloudflare 技能面板显示', exact: true }).isChecked(), true);

  await cloudAssistant.click();
  await page.locator('input[aria-label="cloudflare 助手可用"]:not(:checked)').waitFor();
  assert.equal(await cloudPanel.isChecked(), true);
  assert.equal(writes.length, 1);
  await cloudAssistant.click();
  await page.locator('input[aria-label="cloudflare 助手可用"]:checked').waitFor();
  assert.equal(writes.length, 2);

  failNextPost = true;
  const socialPanel = page.getByRole('switch', { name: 'social-link-notes 技能面板显示', exact: true });
  await socialPanel.click();
  await page.getByRole('alert').filter({ hasText: '保存失败，请重试' }).waitFor();
  assert.equal(await socialPanel.isChecked(), true);

  await load('composer');
  assert.deepEqual(await skillCommands(), [...defaults, 'cloudflare'].map(name => `$${name}`).sort());
  if (screenshotDir) await page.screenshot({
    path: path.join(screenshotDir, 'desktop-panel.png'), fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await load('settings');
  await page.getByRole('heading', { name: '技能（7）' }).waitFor();
  if (screenshotDir) await page.screenshot({
    path: path.join(screenshotDir, 'mobile-settings.png'), fullPage: true,
  });
  const controls = await page.getByRole('switch').evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height };
  }));
  assert.ok(controls.every(control => control.left >= 0 && control.right <= 390));
  assert.ok(controls.every(control => Math.round(control.width) === 18 && Math.round(control.height) === 18));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(pageErrors, []);
  console.log('PASS 桌面与手机：默认只显示 5 个技能；设置页全部技能双开关；面板开关独立持久化；助手开关仍写 Codex；错误提示保留原状态；开启 cloudflare 后其出现在技能面板。');
} finally {
  await browser?.close();
  await server.close();
  await rm(projectRoot, { recursive: true, force: true });
}
