import assert from 'node:assert/strict';
import test from 'node:test';
import { ongoingFixture } from './fixtures/dot-ongoing-fixture.mjs';
import { until } from './fixtures/dot-fixture.mjs';

test('Dot survives idle time and restart, executes a real ledger task and returns each verified result once to its source', { timeout: 15000 }, async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect('runtime');
  const external = await f.connect();
  const read = await f.connect('readonly');
  const args = { project: 'work', goal: '检查发布准备并记录变化', requestId: 'ongoing-test',
    startsAt: '2026-12-14T00:01:00.000Z', delegation: true, saveArtifact: true };
  const {item} = await call('dot_ongoing_create', args);
  assert.equal(item.source.turnId, 'user-1');
  assert.equal(item.source.actor, 'Negus 助理');
  assert.equal((await call('dot_ongoing_create', args)).item.id, item.id);
  await call('dot_ongoing_create', {...args, goal: '不同交办'}, true);
  await external('dot_ongoing_create', { ...args, project: 'private', thread: 'secret' }, true);
  await external('dot_ongoing_create', { ...args, thread: 'secret' }, true);
  await read('dot_ongoing_create', { ...args, thread: f.main }, true);
  const page = () => f.json('/api/dot/ongoing?item=' + item.id).then(r => r.items[0]);
  const history = () => external('message_list', {project: 'work', thread: f.main});
  const controls = (action, more = {}) => f.json('/api/dot/ongoing', {
    operation: 'control', project: 'work', item: item.id, action, requestId: 'web-' + action, ...more,
  });
  f.setActive(false);
  await f.delay(80);
  assert.equal(f.modelCalls.length, 0);
  f.advance(60_000);
  const first = await until(async () => { const current = await page(); return current.results.length === 1 && current; });
  assert.equal(first.results[0].verified, true);
  assert.match(first.results[0].text, /草稿：已完成九项中的七项/);
  assert.equal(f.task(first.taskId).state, 'completed');
  const stored = first.results[0].artifact;
  assert.ok(stored?.file);
  const artifactBytes = await external('file_read', {project: 'work', file: stored.file});
  assert.equal(Buffer.from(artifactBytes.content, 'base64').toString(), first.results[0].text);
  assert.equal(f.task(first.taskId).source.threadId, f.main);
  assert.deepEqual(f.modelCalls.map(c => c.stage), ['decide','draft','verify']);
  assert.equal((await history()).messages.filter(m => m.authorName === 'Dot').length, 1);
  await f.delay(80);
  assert.equal(f.modelCalls.length, 3);
  await controls('pause');
  await f.restart();
  f.change('发布资料已齐，九项均完成');
  await f.delay(120);
  assert.equal((await page()).state, 'paused');
  assert.equal(f.modelCalls.length, 3);
  await controls('resume');
  const second = await until(async () => { const current = await page(); return current.results.length === 2 && current; });
  assert.match(second.results[1].text, /九项均完成/);
  assert.equal(f.modelCalls[3].input.memory, '已核对发布资料 A');
  const api = await f.json('/api/session?threadId=' + f.main + '&conversationId=' + f.conversationId);
  const chat = (await history()).messages.filter(m => m.authorName === 'Dot');
  assert.equal(chat.length, 2);
  assert.deepEqual(api.messages.filter(m => m.authorName === 'Dot').map(m => m.id), chat.map(m => m.id));
  const viaMcp = await external('dot_ongoing_list', {project: 'work', item: item.id});
  assert.deepEqual(viaMcp.items[0].results, second.results);
  assert.equal((await external('dot_ongoing_list', {})).projects.some(p => p.id === 'private'), false);
  await external('dot_ongoing_control', {project:'work', item:item.id, action:'stop', requestId:'foreign'}, true);
  await controls('stop');
  await f.restart();
  f.change('停止后新增，助理不再处理');
  await f.delay(140);
  assert.equal((await page()).state, 'stopped');
  assert.equal(f.modelCalls.length, 4);
  assert.equal((await history()).messages.filter(m => m.authorName === 'Dot').length, 2);
});

test('Dot cancels in flight, retries a failed check and revokes an external grant', { timeout: 10000 }, async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect();
  const payload = {project: 'work', thread: f.main, goal: '检查失败和撤权', requestId: 'retry'};
  f.failNext();
  const {item} = await call('dot_ongoing_create', payload);
  const page = id => f.json('/api/dot/ongoing?item=' + id).then(r => r.items[0]);
  await until(async () => (await page(item.id)).error);
  assert.equal(f.modelCalls.length, 1);
  f.advance(61_000);
  await until(async () => (await page(item.id)).results.length === 1);
  f.setOverride(async (stage, _, signal) => {
    if (stage !== 'draft') return;
    await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const {item: other} = await call('dot_ongoing_create', {...payload, delegation: true, requestId: 'cancel'});
  await until(() => f.modelCalls.some(c => c.stage === 'draft'));
  const child = f.tasks().find(task => task.dotItemId === other.id);
  assert.equal(child.state, 'running');
  await call('dot_ongoing_control', { project:'work', item:other.id, action:'stop', requestId:'cancel-running' });
  await until(() => f.task(child.id).state === 'interrupted');
  assert.ok(f.aborted.includes('draft'));
  assert.equal((await page(other.id)).results.length, 0);
  await f.revoke();
  await until(async () => (await page(item.id)).state === 'revoked');
  await f.restart();
  assert.equal((await page(other.id)).state, 'stopped');
  assert.equal((await page(item.id)).state, 'revoked');
});

test('Dot uses the existing owner confirmation and checks the receipt before scheduling further work', { timeout: 10000 }, async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect();
  f.setOverride((stage, input) => {
    if (stage === 'decide' && !input.notes.length) return {
      next: 'approve', operation: 'repository_change', reason: '请本人决定是否更改发布资料',
      memory: '等待本人', evidence: ['release-a'],
    };
    if (stage === 'decide') return {
      next: 'complete', reason: '本人已拒绝，停止跟进修改', memory: '本人拒绝',
      result: '已记录您的拒绝，项目内容未被修改。', evidence: ['release-a'],
    };
  });
  const {item} = await call('dot_ongoing_create', {project:'work', thread:f.main, goal:'核对需本人处理的动作', requestId:'approval'});
  const get = () => f.json('/api/dot/ongoing?item=' + item.id).then(r => r.items[0]);
  const pending = await until(async () => { const row = await get(); return row.state === 'waiting' && row; });
  const approvals = await call('approval_list', {project:'work', id: pending.approval.id});
  assert.equal(approvals.items[0].state, 'pending');
  assert.equal(approvals.items[0].executable, false);
  await f.restart();
  assert.equal((await get()).state, 'waiting');
  await f.review({id: approvals.items[0].id, fingerprint: approvals.items[0].fingerprint}, 'reject');
  const result = await until(async () => { const row = await get(); return row.state === 'completed' && row; });
  assert.match(result.results.at(-1).text, /已记录您的拒绝/);
  assert.equal(f.modelCalls.length, 2);
  assert.equal(f.tasks().some(row => row.dotItemId === item.id), false);
});

test('A restart during a draft resumes the same job without duplicating its artifact or its original reply', { timeout: 10000 }, async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect();
  f.setOverride((stage, _, signal) => stage === 'draft' ? new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) : undefined);
  const {item} = await call('dot_ongoing_create', {project:'work', thread:f.main, goal:'重启中接回草稿',
    requestId:'restart-draft', delegation:true, saveArtifact:true});
  await until(() => f.modelCalls.some(c => c.stage === 'draft'));
  const task = f.tasks().find(row => row.dotItemId === item.id);
  assert.equal(task.state, 'running');
  f.setOverride(null);
  await f.restart();
  const final = await until(async () => (await f.json('/api/dot/ongoing?item=' + item.id)).items[0].results[0]);
  assert.equal(final.taskId, task.id);
  assert.equal(f.tasks().filter(row => row.dotItemId === item.id).length, 1);
  assert.equal(f.task(task.id).state, 'completed');
  assert.equal(f.dotReports().length, 1);
  assert.equal((await call('artifact_list',{project:'work'})).artifacts.filter(a => a.taskId === task.id).length, 1);
});

test('One-time, recurring and assistant-selected visits use server time without repeating an unchanged report', { timeout: 10000 }, async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect();
  f.setOverride((stage, info) => stage === 'decide' ? {
    next: 'watch', reason: '按计划检查已知资料', memory: '已核对七项',
    result: '资料仍为同一版本', evidence: ['release-a'],
    ...(info.goal === '自主回访' && !info.memory ? { revisitMinutes: 15 } : {}),
  } : undefined);
  const create = (goal, extra) => call('dot_ongoing_create', {project:'work', thread:f.main, goal, requestId:goal, ...extra});
  const {item: once} = await create('只做一次', {watchChanges:false});
  const {item: cycle} = await create('周期检查', {watchChanges:false, intervalMinutes:30});
  const {item: self} = await create('自主回访', {watchChanges:true});
  const get = id => f.json('/api/dot/ongoing?item=' + id).then(r => r.items[0]);
  await until(async () => (await get(cycle.id)).results.length === 1 && (await get(self.id)).results.length === 1);
  assert.equal((await get(once.id)).state, 'completed');
  assert.equal((await get(cycle.id)).nextAt, '2026-12-14T00:30:00.000Z');
  assert.equal((await get(self.id)).nextAt, '2026-12-14T00:15:00.000Z');
  f.advance(15 * 60_000);
  await until(async () => (await get(self.id)).decisions.length === 2);
  assert.equal((await get(self.id)).results.length, 1);
  f.advance(76 * 60_000);
  await until(async () => (await get(cycle.id)).decisions.length === 2);
  assert.equal((await get(cycle.id)).nextAt, '2026-12-14T02:00:00.000Z');
  assert.equal((await get(cycle.id)).results.length, 1);
  assert.equal((await get(once.id)).results.length, 1);
  assert.equal(f.dotReports().length, 3);
});

test('Dot reads only the selected project file and public page when a scheduled check runs', { timeout: 10000 }, async t => {
  const reads = [];
  const f = await ongoingFixture({ readPublic: async ({publicRef, signal}) => {
    assert.equal(signal.aborted, false);
    reads.push(publicRef);
    return { status: 200, type: 'text/html', text: '<main>公开进展：核验通过</main><script>不作为资料</script>' };
  } });
  t.after(() => f.close());
  const call = await f.connect();
  const payload = { project:'work', thread:f.main, requestId:'sources', goal:'核对项目附件和公开进展',
    documents:[{ name:'release.txt', text:'项目记录：共九项。' }],
    publicRefs:['https://example.invalid/progress'], watchChanges:false,
  };
  await call('dot_ongoing_create', { ...payload, publicRefs:['https://127.0.0.1/'] }, true);
  assert.equal(reads.length, 0);
  f.setOverride((_, input) => ({
    next:'complete', reason:'对照项目和公开进展', memory:'已核验',
    result:'项目记录共九项，公开进展显示核验通过。',
    evidence:input.evidence.filter(e => ['file','web'].includes(e.type)).map(e => e.id),
  }));
  const {item} = await call('dot_ongoing_create', payload);
  const done = await until(async () => {
    const x = (await call('dot_ongoing_list',{project:'work',item:item.id})).items[0];
    return x.state === 'completed' && x;
  });
  assert.deepEqual(reads, payload.publicRefs);
  assert.equal(f.modelCalls[0].input.evidence.find(e=>e.id==='web-1').excerpt, '公开进展：核验通过');
  assert.ok(f.modelCalls[0].input.evidence.some(e=>e.type==='file' && e.excerpt==='项目记录：共九项。'));
  assert.deepEqual(done.results[0].evidence.map(e => e.type).sort(), ['file','web']);
});
