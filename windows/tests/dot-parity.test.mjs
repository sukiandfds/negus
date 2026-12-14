import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFile, readFile, mkdir, symlink, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { externalAccess } from '../server/external-assistant/access.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { listenLocalMcp } from '../server/external-assistant/local.mjs';
import { dotFixture, until } from './fixtures/dot-fixture.mjs';

test('Dot shares real HTTP and MCP state, scopes records and follows, and observes the original stop', { timeout: 20000 }, async () => {
  const f = await dotFixture();
  const clients = [];
  let runtime;
  try {
    const access = externalAccess(f.root);
    await access.grant(0, ['work'], new Set(['work','private']), false, 'remote-dot-test', 'work');
    const { secret } = await access.issue(1, 'remote-dot-test');
    const connect = async (url, authorization) => {
      const client = new Client({ name: 'dot-test', version: '1' });
      clients.push(client);
      await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization } } }));
      return client;
    };
    const remote = await connect(f.base + '/mcp/muse', 'Bearer ' + secret);
    runtime = await listenRuntimeMcp(f.runtimeServer);
    const config = runtime.config('test-lease', () => ({
      actor: 'Negus 测试员工', level: 'read', nativeTools: true, projects: ['work', 'dot-work'],
    }))['mcp_servers.negus'];
    const internal = await connect(config.url, config.http_headers.Authorization);
    const dotTools = async client => (await client.listTools()).tools.filter(t => t.name.startsWith('dot_'));
    assert.deepEqual(await dotTools(internal), await dotTools(remote));
    const call = (client, name, args = {}) => client.callTool({ name, arguments: args });
    const use = async (client, name, args = {}) => {
      const reply = await call(client, name, args);
      const result = JSON.parse(reply.content[0].text);
      assert.ok(!reply.isError, JSON.stringify(result));
      return result;
    };
    const list = reply => reply.sections.flatMap(section => section.items);
    const browser = () => f.json('/api/dot/briefing');
    const rowFor = (reply, task) => list(reply).find(row => row.taskId === task.id);
    const remoteRead = () => use(remote, 'dot_briefing');
    assert.equal((await fetch(f.base + '/api/dot/briefing')).status, 401);
    const web = await browser(), scoped = await remoteRead();
    assert.equal(web.assistant.threadId, 'dot-home');
    assert.equal(scoped.assistant, null);
    assert.deepEqual(list(scoped), list(web).filter(row => row.projectId === 'work'));
    for (const forbidden of ['普通前台记录', '仅私有项目可见任务', '私密来源', '私有日程名称', 'hidden path']) {
      assert.ok(!JSON.stringify(scoped).includes(forbidden), forbidden);
    }
    assert.equal((await call(remote, 'dot_briefing', { project: 'private' })).isError, true);
    assert.equal((await call(remote, 'dot_follow', { project: 'work', item: 'task:' + f.hidden.id,
      action: 'follow', requestId: 'foreign' })).isError, true);
    assert.equal((await call(internal, 'dot_follow', { project: 'private', item: 'task:' + f.hidden.id,
      action: 'follow', requestId: 'foreign' })).isError, true);
    const employeeScope = await use(internal, 'dot_briefing');
    assert.equal(employeeScope.assistant.threadId, 'dot-home');
    assert.ok(!JSON.stringify(employeeScope).includes('hidden-task-thread'));
    assert.equal((await call(internal, 'dot_follow', { project: 'dot-work', item: 'task:' + f.hidden.id,
      action: 'follow', requestId: 'foreign-via-assignee' })).isError, true);
    assert.equal(rowFor(scoped, f.running).href, '/?thread=origin');
    assert.equal(rowFor(scoped, f.queued).state, 'queued');
    assert.equal(rowFor(scoped, f.delivers).state, 'deliveryFailed');
    assert.equal(rowFor(scoped, f.delivers).resultSummary, '核验文件已完成');
    const group = id => scoped.sections.find(section => section.id === id).items;
    assert.equal(group('needsAttention').length, 0);
    assert.equal(group('results').filter(row => row.label === '已完成 · 回传失败').length, 15);
    assert.equal(group('history').length, 36);
    assert.equal(group('history').filter(row => row.label.startsWith('执行失败')).length, 15);
    assert.equal(group('history').filter(row => row.label.startsWith('执行中断')).length, 21);
    const both = group('history').find(row => row.taskId === 'past-0');
    assert.equal(both.label, '执行失败 · 回传失败');
    assert.equal(both.summary, '执行记录 0');
    assert.equal(both.deliveryError, '回传通道关闭');
    assert.equal(rowFor(scoped, f.delivers).section, 'results');
    assert.equal(rowFor(scoped, f.delivers).summary, '核验文件已完成');
    assert.equal(rowFor(scoped, f.delivers).deliveryError, '原对话投递通道关闭');
    assert.equal(rowFor(scoped, f.finished).state, 'completed');
    assert.ok(list(scoped).some(row => row.href === '/?view=group&roomId=fixture-room'));
    assert.ok(list(scoped).some(row => row.title === '每日清单' && row.nextAt));
    assert.ok(scoped.scheduleIssue);
    assert.equal((await f.request('/api/dot/follow', { item: 'constructor', action: 'follow' })).status, 403);

    const item = rowFor(scoped, f.running).id;
    const args = { project: 'work', item };
    const starts = [...f.starts];
    assert.equal((await use(remote, 'dot_follow', { ...args, action: 'follow', requestId: 'follow' })).actor, 'remote-dot-test');
    assert.equal(rowFor(await browser(), f.running).followed, true);
    assert.equal(rowFor(await browser(), f.running).unread, false);
    f.setPhase('task-running', 'waitingOnApproval');
    const waiting = rowFor(await browser(), f.running);
    assert.equal(waiting.state, 'approval');
    assert.equal(waiting.section, 'needsAttention');
    assert.equal((await remoteRead()).focusId, waiting.id);
    assert.equal((await browser()).focusId, waiting.id);
    assert.equal(waiting.taskHref, '/?thread=task-running');
    assert.equal(rowFor(scoped, f.finished).taskHref, '/?thread=task-finished');
    assert.equal(waiting.unread, true);
    f.restartReadModel();
    const reopened = await use(internal, 'dot_briefing', { updatesOnly: true });
    assert.equal(reopened.unreadCount, 1);
    assert.equal(reopened.updates[0].revision, waiting.revision);
    f.setPhase('task-running', 'waitingOnUserInput');
    assert.equal((await f.request('/api/dot/follow', { item, action: 'read', revision: waiting.revision })).status, 409);
    const newer = rowFor(await remoteRead(), f.running);
    assert.equal(newer.state, 'input');
    await f.json('/api/dot/follow', { item, action: 'read', revision: newer.revision });
    assert.equal((await use(internal, 'dot_briefing', { updatesOnly: true })).unreadCount, 0);
    assert.deepEqual(f.starts, starts);

    if (process.getuid) {
      const privateDir = path.join(f.root, 'runtime', 'local-mcp');
      await mkdir(privateDir, { recursive: true, mode: 0o700 });
      const scripts = path.join(f.root, 'scripts');
      const bridge = path.join(scripts, 'negus-mcp.mjs');
      await mkdir(scripts);
      await Promise.all([
        copyFile(new URL('../../scripts/negus-mcp.mjs', import.meta.url), bridge),
        symlink(realpathSync(new URL('../../node_modules', import.meta.url)), path.join(f.root, 'node_modules'), 'dir'),
        symlink(realpathSync(new URL('..', import.meta.url)), path.join(f.root, 'windows'), 'dir'),
        writeFile(path.join(privateDir, 'grant.json'), JSON.stringify({ id: 'local-fixture', level: 'read', projects: ['work'] })),
        writeFile(path.join(f.root, 'runtime', 'negus-web-demo.json'), JSON.stringify({ pid: process.pid })),
      ]);
      const closeLocal = await listenLocalMcp(f.root, f.localServer);
      const local = new Client({ name: 'dot-local', version: '1' });
      try {
        await local.connect(new StdioClientTransport({ command: process.execPath, args: [bridge] }));
        assert.deepEqual(await dotTools(local), await dotTools(remote));
        assert.equal((await use(local, 'dot_briefing', { updatesOnly: true })).unreadCount, 0);
        await use(local, 'dot_follow', { ...args, action: 'unfollow', requestId: 'local-unfollow' });
        assert.equal(rowFor(await browser(), f.running).followed, false);
      } finally { await local.close(); closeLocal(); }
    }

    await f.json('/api/dot/follow', { item: 'task:' + f.stops.id, action: 'follow' });
    await f.json('/api/tasks/action', { taskId: f.stops.id, action: 'stop' });
    await until(() => f.service.taskById(f.stops.id).state === 'interrupted');
    const stopped = rowFor(await browser(), f.stops);
    assert.equal(stopped.state, 'stopped');
    assert.equal(stopped.unread, true);
    assert.equal(rowFor(await browser(), f.running).state, 'input');
    await use(internal, 'dot_follow', { ...args, item: stopped.id, action: 'read', revision: stopped.revision, requestId: 'read' });
    assert.equal(rowFor(await browser(), f.stops).unread, false);
    await use(internal, 'dot_follow', { ...args, action: 'unfollow', requestId: 'unfollow' });
    assert.equal(rowFor(await browser(), f.running).followed, false);
    await f.restartKernel();
    assert.equal(rowFor(await browser(), f.stops).state, 'stopped');
    assert.equal(f.starts.filter(id => id === f.stops.id).length, 1);
    assert.ok(!f.observed.includes(f.stops.id));
    const prefs = JSON.parse(await readFile(path.join(f.root, 'runtime/dot-follows.json'), 'utf8'));
    assert.equal(prefs.follows[stopped.id].actor, 'Negus 测试员工');
    assert.ok(!JSON.stringify(prefs).includes('独立停止事项'));
  } finally {
    await Promise.all(clients.map(client => client.close()));
    await runtime?.close();
    await f.close();
  }
});
