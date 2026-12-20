import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createModelDefaultsStore } from '../server/models/model-defaults-store.mjs';

test('missing and empty defaults remain persisted data; explicit values stay unchanged', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-model-defaults-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'model-defaults.json');
  const store = createModelDefaultsStore(file);
  const empty = { providerId: '', model: '', effort: '', archivedProviderIds: [] };
  assert.deepEqual(await store.read(), empty);
  assert.deepEqual(await store.save({}), empty);
  const selected = { providerId: 'channel-a', model: 'channel-a::model-a', effort: 'low', archivedProviderIds: [] };
  assert.deepEqual(await store.save(selected), selected);
  assert.deepEqual(await store.read(), selected);
});

test('channel saves preserve other selections, order writes and distinguish partial failure', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-model-defaults-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'model-defaults.json');
  const store = createModelDefaultsStore(file);
  const selected = { providerId: 'ccswitch_a', model: 'ccswitch_a::A', effort: 'high', archivedProviderIds: ['hidden'] };
  await store.save(selected);
  const edit = id => store.saveChannel(async () => ({ saved: true, id, changedModel: 'B' }));
  await edit('other');
  assert.deepEqual(await store.read(), selected);
  await assert.rejects(store.saveChannel(async () => { throw Error('stale'); }), /stale/);
  assert.deepEqual(await store.read(), selected);
  const explicit = { ...selected, model: 'ccswitch_a::C', effort: 'low' };
  const [edited] = await Promise.all([edit('a'), store.save(explicit)]);
  assert.deepEqual(edited.defaults, { ...selected, model: 'ccswitch_a::B' });
  assert.deepEqual(await store.read(), explicit);
  await fs.writeFile(file, '{');
  assert.deepEqual(await edit('a'), { saved: true, id: 'a', defaultsSyncFailed: true });
  assert.equal(await fs.readFile(file, 'utf8'), '{');
});
