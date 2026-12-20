import assert from 'node:assert/strict';
import test from 'node:test';
import { ongoingFixture } from './fixtures/dot-ongoing-fixture.mjs';
import { until } from './fixtures/dot-fixture.mjs';

test('Dot follows the selected schedule even when a model suggests a later visit', async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect('runtime');
  const page = id => f.json('/api/dot/ongoing?item=' + id).then(r => r.items[0]);
  const create = async (goal, extras) => {
    const {item} = await call('dot_ongoing_create', {project:'work', requestId:goal, goal, ...extras});
    return until(async () => { const row = await page(item.id); return row.decisions.length && row; });
  };
  f.setOverride((_, input) => ({
    next: 'watch', memory: 'checked', reason: '检查结束', result: input.goal,
    ...(input.goal === '一次' && { revisitMinutes: 15 }),
  }));
  const once = await create('一次', {watchChanges:false});
  assert.equal(once.state, 'completed');
  assert.equal(once.nextAt, null);
  const cycle = await create('每十五分钟检查', {intervalMinutes:15});
  const deadline = Date.parse(cycle.nextAt);
  f.advance(60_000);
  f.change('第八项已完成');
  await until(async () => (await page(cycle.id)).decisions.length === 2);
  assert.equal(Date.parse((await page(cycle.id)).nextAt), deadline);
  f.advance(14 * 60_000);
  await until(async () => (await page(cycle.id)).decisions.length === 3);
  await f.restart();
  f.advance(48 * 60_000);
  await until(async () => (await page(cycle.id)).decisions.length === 4);
  await f.delay(100);
  const current = await page(cycle.id);
  assert.equal(Date.parse(current.nextAt), deadline + 60 * 60_000);
  assert.equal(current.results.length, 1);
  assert.equal(f.modelCalls.length, 5);
  assert.equal(f.modelCalls.at(-1).input.plan.intervalMinutes, 15);
  assert.equal(f.modelCalls.filter(c => c.input.goal === '一次').length, 1);
});

test('Dot invalidates a cached conversation even when the new report sorts before the old one', async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect('runtime');
  const session = revision => f.json('/api/session?view=1&threadId=' + f.main + '&conversationId=' + f.conversationId +
    (revision ? '&sourceRevision=' + encodeURIComponent(revision) : ''));
  f.setOverride((_, input) => ({next:'complete', reason:'已核对', memory:'', result:input.goal}));
  const make = async (goal, n) => {
    await call('dot_ongoing_create', {project:'work', requestId:goal, goal});
    await until(() => f.dotReports().length === n);
  };
  f.advance(2000);
  await make('先返回的成果', 1);
  const first = await session();
  assert.equal(first.session.messages.length, 2);
  f.advance(-1000);
  await make('时间较早的成果', 2);
  const next = await session(first.sourceRevision);
  assert.notEqual(next.sourceRevision, first.sourceRevision);
  assert.deepEqual(next.session.messages.slice(1).map(m => m.text), ['时间较早的成果', '先返回的成果']);
  assert.equal((await session(next.sourceRevision)).session, null);
});

test('Parallel matters retain their own context and stopping one releases its slot without delivering a late reply', async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect('runtime');
  const release = Promise.withResolvers();
  f.setOverride(async (_, input, signal) => {
    if (input.goal === '甲') {
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true}));
    }
    if (input.goal === '乙') await release.promise;
    return {next:'complete', result:'交付' + input.goal, memory:input.goal, reason:'独立验收'};
  });
  const create = goal => call('dot_ongoing_create', {project:'work', requestId:goal, goal});
  const {item:a} = await create('甲');
  await create('乙');
  await create('丙');
  await until(() => f.modelCalls.length >= 2);
  await f.delay(60);
  assert.deepEqual(f.modelCalls.map(e => e.input.goal).sort(), ['乙','甲'].sort());
  try {
    await call('dot_ongoing_control', {project:'work', action:'stop', item:a.id, requestId:'stop-first'});
    await until(() => f.dotReports().length);
    assert.equal(f.dotReports()[0].text,'交付丙');
  } finally { release.resolve(); }
  await until(() => f.dotReports().length === 2);
  await f.restart();
  const reconnected = await f.connect('runtime');
  const {items} = await reconnected('dot_ongoing_list', {project:'work'});
  assert.equal(items.find(r => r.id === a.id).state, 'stopped');
  assert.deepEqual(items.filter(r => r.state === 'completed').map(r => r.memory).sort(), ['乙','丙'].sort());
  assert.equal(f.modelCalls.length,3);
});

test('Dot never passes off an unverified draft as a finished one-time job', async t => {
  const f = await ongoingFixture();
  t.after(() => f.close());
  const call = await f.connect('runtime');
  f.setOverride(stage => stage === 'verify' ? {
    next:'watch', result:'尚待核验的稿件', verifiedTask:false, memory:'', reason:'缺证据',
  } : undefined);
  const {item} = await call('dot_ongoing_create', {project:'work', goal:'整理一份稿件', requestId:'verify',
    watchChanges:false, delegation:true, saveArtifact:true});
  const row = await until(async () => {
    const r = (await f.json('/api/dot/ongoing?item=' + item.id)).items[0];
    return (r.error || r.results.length) && r;
  });
  assert.notEqual(row.state, 'completed');
  assert.equal(row.results.length, 0);
  assert.equal(f.dotReports().length, 0);
});
