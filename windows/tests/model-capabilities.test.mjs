import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withVerifiedReasoning } from '../server/models/model-capabilities.mjs';
import { catalogDefaultEffort, verifiedContextWindow } from '../server/models/model-catalog.mjs';

const efforts = model => withVerifiedReasoning({ model, supportedReasoningEfforts: [] }).supportedReasoningEfforts;
function catalog(t, models) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'negus-capabilities-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => home);
  if (!models) return;
  fs.mkdirSync(path.join(home, '.codex'));
  fs.writeFileSync(path.join(home, '.codex', 'negus-models.json'), JSON.stringify({ models }));
}

test('provider and shared directory efforts take precedence over presets', t => {
  const levels = [{ reasoningEffort: 'minimal', description: 'Fast' }];
  catalog(t, [{ slug: 'gpt-5.5', supportedReasoningEfforts: levels },
    { slug: 'grok-4.6', supported_reasoning_levels: [] }]);
  const entry = { model: 'gpt-5.5', supportedReasoningEfforts: [{ reasoningEffort: 'high' }] };
  assert.equal(withVerifiedReasoning(entry), entry);
  assert.deepEqual(efforts(entry.model), levels);
  assert.deepEqual(efforts('grok-4.6'), []);
});

test('new slug uses shared levels, default and context with provider prefixes', t => {
  catalog(t, [{ slug: 'future', default_reasoning_level: 'high', context_window: 12345,
    supported_reasoning_levels: [{ effort: 'high', description: 'Detailed' }] },
    { slug: 'deepseek-flash', context_window: 101, effective_context_window_percent: 90 }]);
  assert.equal(catalogDefaultEffort('vip::future'), 'high');
  assert.deepEqual(efforts('vip::future'), [{ reasoningEffort: 'high', description: 'Detailed' }]);
  assert.equal(verifiedContextWindow('vip::future'), 12345);
  assert.equal(verifiedContextWindow('deepseek-flash'), 90);
});

for (const models of [undefined, [{ slug: 'gpt-5.5' }, { slug: 'deepseek-flash' }]]) {
  test(models ? 'missing fields retain fallbacks' : 'missing catalog retains fallbacks', t => {
    catalog(t, models);
    assert.deepEqual(efforts('gpt-5.5').map(level => level.reasoningEffort), ['low', 'medium', 'high', 'xhigh']);
    assert.deepEqual(efforts('future'), []);
    assert.equal(catalogDefaultEffort('future'), '');
    assert.equal(verifiedContextWindow('future'), null);
    assert.equal(verifiedContextWindow('vip::deepseek-flash'), 996147);
  });
}
