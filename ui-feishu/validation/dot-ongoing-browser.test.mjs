import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ongoingFixture } from '../../windows/tests/fixtures/dot-ongoing-fixture.mjs';
import { until } from '../../windows/tests/fixtures/dot-fixture.mjs';

const build = process.env.DOT_BUILD_DIR;
assert.ok(build, 'Set DOT_BUILD_DIR to the isolated Vite build');
const output = process.env.DOT_OUTPUT || await mkdtemp('/tmp/negus-dot-ongoing-evidence-');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ||
  '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const f = await ongoingFixture({ staticDir: build, readPublic: async ({publicRef}) => {
  assert.equal(publicRef, 'https://example.org/release');
  return {status:200, text:'本周发布资料', type:'text/plain'};
} });
const results = [];
let browser;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome' });
  const mcp = await f.connect();
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 375, height: 812 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(6000);
    const name = viewport.width > 400 ? '电脑' : '手机';
    // Stub unrelated provider discovery and the sidebar index. Dot, SSE, project directory,
    // artifact downloads, and the original conversation body all read the real fixture HTTP service.
    await page.route('**/api/**', async route => {
      const u = new URL(route.request().url()), key = u.pathname;
      if (key.startsWith('/api/dot/') || key.startsWith('/api/media/') ||
          ['/api/session','/api/tasks','/api/project-directory','/api/desktop/workspace'].includes(key)) {
        return route.continue();
      }
      assert.notEqual(key, '/api/session/message', '页面交办走事项服务，原对话不收到伪造用户消息');
      const values = {
        '/api/project': { name: 'Dot 验收', root: '/fixture', mode: 'interactive' },
        '/api/sessions': [{ threadId: f.main, id: f.main, title: '原助理对话', source: 'codex', messageCount: 1,
          updatedAt: f.at, latestUser: '请持续跟踪发布资料', latestAssistant: '', sourceRevision: 'r1' }],
        '/api/thread-residency': { threadIds: [] }, '/api/models': [], '/api/model-channels': { channels: [] },
        '/api/group/rooms': { rooms: [] },
      };
      return route.fulfill({ json: values[key] || {} });
    });
    const button = (locator, text) => locator.getByRole('button', { name: text, exact: true });
    const nav = page.getByLabel('功能导航');
    await page.goto(f.base + '/?token=' + f.token + (viewport.width > 400 ? '&thread=' + f.main + '&conversation=' + f.conversationId : ''));
    await button(nav, 'Dot').click();
    const region = page.getByRole('region', { name: '持续事项' });
    const before = await mcp('dot_ongoing_list', {project:'work'});
    await button(region, '新建持续事项').click();
    const title = name + ' · 持续核对发布资料';
    await region.getByLabel('要持续负责什么？').fill(title);
    await region.getByLabel('授权项目').selectOption('work');
    await region.getByLabel('何时检查').selectOption('cycle');
    assert.equal(await region.getByLabel('检查间隔（分钟）').inputValue(), '1440');
    await region.getByText('添加文件或公开网页').click();
    const fileText = name + '隔离验收文件';
    await region.locator('input[type=file]').setInputFiles({name:'清单.txt', mimeType:'text/plain', buffer:Buffer.from(fileText)});
    await region.getByLabel(/公开网页（每行/).fill('https://example.org/release');
    await region.getByLabel('允许助理创建后台草稿任务').check();
    await region.getByLabel('把核验通过的草稿保存为项目成果').check();
    assert.equal(await region.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: path.join(output, viewport.width + '-form.png') });
    await button(region, '交办事项').click();
    const card = region.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await card.getByRole('heading', { name: '最新成果' }).waitFor();
    const after = await mcp('dot_ongoing_list',{project:'work'});
    const item = after.items.find(row => !before.items.some(prev => prev.id === row.id));
    assert.equal(item.goal, title);
    assert.equal(item.source.actor, 'user');
    assert.deepEqual(item.scope.publicRefs, ['https://example.org/release']);
    const attachment = await mcp('file_read', {project:'work', file:item.scope.files[0]});
    assert.equal(Buffer.from(attachment.content, 'base64').toString(), fileText);
    assert.ok(item.results[0].artifact?.id);
    await card.getByText('进展、成果和依据', { exact: true }).click();
    await card.getByText(/对照交付记录核实草稿/).waitFor();
    const evidence = card.getByRole('link', { name: '发布资料 A', exact: true });
    await evidence.waitFor();
    await card.scrollIntoViewIfNeeded();
    const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('link', { name: '下载项目成果' }).click()]);
    assert.equal(download.suggestedFilename(), item.results[0].artifact.name);
    await page.screenshot({ path: path.join(output, viewport.width + '-result.png') });
    await button(card, '暂停').click();
    await card.getByText('已暂停', { exact: true }).waitFor();
    await button(card, '补充指示').click();
    await card.getByLabel('新的指示').fill('请保留已经核对的七项');
    await button(card, '保存指示').click();
    await until(async () => (await mcp('dot_ongoing_list', {project:'work',item:item.id})).items[0].notes.length);
    await button(card, '恢复').click();
    await until(async () => (await mcp('dot_ongoing_list', {project:'work',item:item.id})).items[0].state === 'active');
    await button(card, '停止').click();
    await card.getByText('已停止', { exact: true }).waitFor();
    await card.getByRole('link', { name: '回到原对话' }).click();
    assert.equal(new URL(page.url()).searchParams.get('thread'), f.main);
    await page.locator('.chat-workspace').getByText(item.results[0].text, { exact: true }).first().waitFor();
    const thread = await mcp('message_list',{project:'work',thread:f.main});
    assert.ok(thread.messages.some(m=>m.text===item.results[0].text && m.authorName==='Dot'));
    results.push({ viewport, itemId: item.id, artifactId: item.results[0].artifact.id, taskId: item.taskId,
      actions: ['新建持续事项','选择文件','指定公开网页','交办事项','查看依据','下载项目成果','暂停','补充指示','恢复','停止','回到原对话'],
      verifiedInMcp: true, origin: f.main });
    await page.close();
  }
  await writeFile(path.join(output,'result.json'), JSON.stringify({ model: '隔离 Responses 流适配器', results }, null, 2));
  console.log(JSON.stringify({ output, widths: results.map(r=>r.viewport.width) }));
} finally {
  await browser?.close();
  await f.close();
}
