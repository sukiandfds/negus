import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { dotFixture, until } from '../../windows/tests/fixtures/dot-fixture.mjs';

const build = process.env.DOT_BUILD_DIR;
assert.ok(build, 'DOT_BUILD_DIR must point to an isolated production build');
const output = process.env.DOT_OUTPUT || await mkdtemp(path.join(os.tmpdir(), 'negus-dot-evidence-'));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ||
  '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fixture = await dotFixture({ staticDir: build });
let browser, current;
try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome' });
  const captures = [];
  const setup = async viewport => {
    const page = await browser.newPage({ viewport });
    current = page;
    page.on('pageerror', error => console.error('browser error:', error));
    page.setDefaultTimeout(10000);
    const summaries = fixture.entries.flatMap(p => p.conversations.filter(c => c.id).map(row => ({
      threadId: row.threadId, title: row.title, source: 'codex', sourceRevision: 'r1',
      messageCount: 1, updatedAt: fixture.at, latestUser: '', latestAssistant: '',
    })));
    // Unrelated provider/history operations are read-only fixtures. Dot reads,
    // writes, streaming events, directory and task operations hit the server.
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const threadId = url.searchParams.get('threadId');
      const key = url.pathname;
      if (key === '/api/dot/ongoing') return route.fulfill({ json: { items: [], projects: [] } });
      if (key.startsWith('/api/dot/') || ['/api/project-directory','/api/tasks','/api/tasks/action','/api/desktop/workspace'].includes(key)) return route.continue();
      assert.notEqual(key, '/api/session/message', 'Dot must never send a message on entry');
      assert.notEqual(key, '/api/agent-conversations/open', 'The existing assistant is already bound');
      let json = {};
      if (key === '/api/project') json = { name: 'Dot 验收', root: '/fixture', mode: 'interactive' };
      if (key === '/api/sessions') json = summaries;
      if (key === '/api/thread-residency') json = { threadIds: [] };
      if (key === '/api/models') json = [];
      if (key === '/api/model-channels') json = { channels: [] };
      if (key === '/api/settings/image-generation') json = { revision: '', defaultId: '', configurations: [] };
      if (key === '/api/group/rooms') json = { rooms: [fixture.room] };
      if (key === '/api/group/snapshot') json = { room: fixture.room, messages: [], agents: [], members: [] };
      if (key === '/api/session') json = {
        session: { ...summaries.find(s => s.threadId === threadId), messages: [{
          id: 'msg-' + threadId, role: 'assistant', text: threadId === 'dot-home' ? '同一个长期助理对话' : '原对话的文字',
          createdAt: fixture.at,
        }] },
        sourceRevision: 'r1', status: { type: 'execution_status', threadId, active: false, phase: 'idle', activities: [] },
        context: { phase: 'idle', threadId }, goal: null, queue: [], input: null,
      };
      return route.fulfill({ json });
    });
    return page;
  };
  const btn = (page, name) => page.getByRole('button', { name, exact: true });
  const nav = (page, name) => btn(page.getByLabel('功能导航'), name);
  const card = (page, title) => page.locator('.dot-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const checkBriefing = async page => {
    const history = page.getByRole('region', { name: '历史异常' });
    const result = card(page, '投递异常事项');
    await result.getByText('已完成 · 回传失败', { exact: true }).waitFor();
    assert.equal(await result.getByText('核验文件已完成', { exact: true }).count(), 1);
    await result.getByText('查看回传失败原因').click();
    await result.locator('details[open]').filter({ hasText: '原对话投递通道关闭' }).waitFor();
    assert.equal(await history.locator('.dot-card').count(), 0);
    await btn(history, '查看全部 36 项').click();
    assert.equal(await history.locator('.dot-card').count(), 36);
    await history.getByText('执行失败 · 回传失败', { exact: true }).first().waitFor();
    await btn(history, '收起').click();
    assert.equal(await history.locator('.dot-card').count(), 0);
  };
  const save = async (page, label) => {
    captures.push(label + '.png');
    await page.screenshot({ path: path.join(output, label + '.png') });
  };
  const desktop = await setup({ width: 1440, height: 1000 });
  const message = (page, text) => page.locator('.chat-workspace').getByText(text, { exact: true });
  await desktop.goto(fixture.base + '/?token=' + fixture.token + '&thread=origin');
  await message(desktop, '原对话的文字').waitFor();
  const draft = desktop.locator('.chat-workspace textarea').first();
  await draft.fill('原对话未发送草稿');
  await nav(desktop, 'Dot').click();
  await desktop.getByRole('heading', { name: 'Dot', exact: true }).waitFor();
  await desktop.goBack();
  await message(desktop, '原对话的文字').waitFor({ timeout: 2500 });
  assert.equal(await draft.inputValue(), '原对话未发送草稿');
  await desktop.goForward();
  await desktop.getByRole('heading', { name: 'Dot', exact: true }).waitFor();
  for (const group of ['进行中', '计划', '已有结果', '历史异常'])
    await desktop.getByRole('region', { name: group }).waitFor();
  assert.equal(await desktop.locator('.dot-sections section').first().getAttribute('aria-label'), '进行中');
  await checkBriefing(desktop);
  const ongoing = card(desktop, '复核交付清单');
  await btn(ongoing, '关注').click();
  await btn(ongoing, '取消关注').waitFor();
  await nav(desktop, '消息').click();
  assert.equal(await draft.inputValue(), '原对话未发送草稿');
  await nav(desktop, '任务').click();
  await desktop.getByRole('heading', { name: '任务', exact: true }).waitFor();
  await nav(desktop, '工作伙伴').click();
  await desktop.getByRole('heading', { name: '工作伙伴', exact: true }).waitFor();
  await nav(desktop, '消息').click();
  fixture.setPhase('task-running', 'waitingOnApproval');
  await desktop.locator('.dot-rail-badge').getByText('1', { exact: true }).waitFor();
  await nav(desktop, 'Dot').click();
  await ongoing.getByText('等待确认', { exact: true }).waitFor();
  assert.equal(await desktop.locator('.dot-sections section').first().getAttribute('aria-label'), '按需处理');
  await desktop.reload();
  await ongoing.getByText('有更新', { exact: true }).waitFor();
  const focus = desktop.locator('.dot-focus');
  await focus.getByText('等待确认', { exact: true }).waitFor();
  await save(desktop, 'desktop-reminder');
  await focus.click();
  await message(desktop, '原对话的文字').waitFor();
  assert.equal(new URL(desktop.url()).searchParams.get('thread'), 'task-running');
  await desktop.goBack();
  await ongoing.getByText('有更新', { exact: true }).waitFor();
  await desktop.route('**/api/dot/briefing', route => route.fulfill({
    status: 503, json: { error: '任务数据暂时读取失败' },
  }), { times: 1 });
  await btn(desktop, '刷新简报').click();
  await desktop.getByRole('alert').filter({ hasText: '当前显示上次读取的内容' }).waitFor();
  await btn(desktop, '刷新简报').click();
  await desktop.getByRole('alert').filter({ hasText: '当前显示上次读取的内容' }).waitFor({ state: 'hidden' });
  await btn(ongoing, '标记已阅').click();
  await btn(ongoing, '标记已阅').waitFor({ state: 'hidden' });
  await ongoing.getByRole('link', { name: '回原对话' }).click();
  await message(desktop, '原对话的文字').waitFor();

  await nav(desktop, 'Dot').click();
  await btn(desktop, '和助理说说').click();
  await message(desktop, '同一个长期助理对话').waitFor();
  assert.equal(new URL(desktop.url()).searchParams.get('thread'), 'dot-home');
  await nav(desktop, '设置').click();
  await desktop.getByLabel('设置导航').waitFor();
  await btn(desktop, '返回原页面').click();
  await desktop.getByLabel('设置导航').waitFor({ state: 'hidden' });
  await nav(desktop, 'Dot').click();
  await card(desktop, '群验收事项').getByRole('link', { name: '回原群' }).click();
  await desktop.getByRole('heading', { name: '验收群', exact: true }).waitFor();
  assert.equal(new URL(desktop.url()).searchParams.get('roomId'), fixture.room.id);

  const mobile = await setup({ width: 375, height: 812 });
  await mobile.goto(fixture.base + '/?token=' + fixture.token);
  await nav(mobile, '消息').waitFor();
  await nav(mobile, 'Dot').click();
  const navPositions = await Promise.all(['消息', 'Dot', '工作伙伴', '任务', '设置'].map(name => nav(mobile, name).boundingBox()));
  assert.ok(navPositions.every(rect => rect && rect.y === navPositions[0].y && rect.y + rect.height <= 812));
  assert.equal(await mobile.locator('.dot-page').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await btn(card(mobile, '复核交付清单'), '取消关注').waitFor();
  assert.equal(await mobile.locator('.dot-sections section').first().getAttribute('aria-label'), '按需处理');
  await checkBriefing(mobile);
  await btn(mobile, '和助理说说').click();
  await message(mobile, '同一个长期助理对话').waitFor();
  fixture.finish(fixture.running, '核对完毕：交付清单已整理');
  await until(() => fixture.service.taskById(fixture.running.id).state === 'completed');
  await btn(mobile, 'Dot · 1 条关注更新').click();
  const completed = card(mobile, '复核交付清单');
  await mobile.locator('.dot-focus').getByText('已完成', { exact: true }).waitFor();
  await completed.getByText('核对完毕：交付清单已整理', { exact: true }).waitFor();
  await mobile.reload();
  await completed.getByText('有更新', { exact: true }).waitFor();
  await save(mobile, 'mobile-overview');
  await completed.scrollIntoViewIfNeeded();
  await save(mobile, 'mobile-result');
  await btn(completed, '取消关注').click();
  await btn(completed, '关注').waitFor();
  assert.equal(await mobile.locator('.dot-rail-badge').count(), 0);
  await completed.getByRole('link', { name: '回原对话' }).click();
  await message(mobile, '原对话的文字').waitFor();
  await btn(mobile, '返回消息列表').click();
  await nav(mobile, '任务').click();
  await mobile.getByRole('heading', { name: '任务', exact: true }).waitFor();
  await nav(mobile, '消息').click();
  await mobile.getByRole('heading', { name: '消息', exact: true }).waitFor();

  assert.equal(fixture.calls.filter(([method, url]) => method === 'POST' && url === '/api/dot/follow').length, 3);
  assert.equal(fixture.calls.filter(([method, url]) => method === 'POST' && url === '/api/session/message').length, 0);
  await writeFile(path.join(output, 'result.json'), JSON.stringify({
    passed: true, viewports: [[1440, 1000], [375, 812]], captures,
    scopedFixture: true, liveSse: true, persistedRead: true, existingDraft: true,
    views: ['消息','工作伙伴','任务','设置','回原对话','回原群','长期助理对话'],
    actions: ['浏览器后退与前进','关注','跨页提醒','重开','标记已阅','取消关注','展开与收起36条历史异常','查看已完成任务的回传失败原因'],
    modelMessages: 0,
  }, null, 2) + '\n');
  console.log('PASS Dot desktop and narrow browser controls:', output);
} catch (error) {
  await current?.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  if (current) console.error(current.url(), (await current.locator('body').innerText()).slice(0, 1200));
  throw error;
} finally {
  await browser?.close();
  await fixture.close();
}
