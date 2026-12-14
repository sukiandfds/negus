import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { registerHandoffTools } from '../server/external-assistant/handoff-tools.mjs';

const selection = { modelProviderId: 'vip', model: 'gpt-6.3-astra', reasoningEffort: 'low' };

function fixture() {
  const tools = {};
  const calls = [];
  function register(name, description, fields, run, enabled, write, { requestId }) {
    tools[name] = { schema: z.object({ ...fields, requestId }), run };
  }
  registerHandoffTools(register, {
    allowsHandoff: name => name === 'delegate_task',
    handoff: input => calls.push(input),
  });
  return { tools, calls };
}

for (const [label, options] of [
  ['explicit selection', selection],
  ['no selection', {}],
  ['model only', { model: selection.model }],
  ['provider only', { modelProviderId: selection.modelProviderId }],
  ['effort only', { reasoningEffort: selection.reasoningEffort }],
]) {
  test('delegate_task forwards ' + label + ' unchanged to handoff', async () => {
    const { tools, calls } = fixture();
    const { schema, run } = tools.delegate_task;
    const input = { requestId: 'req-1', agentId: 'developer', title: 'Check', instructions: 'Review', ...options };
    await run(schema.parse(input), null, null, { checkGrant: async () => {} });
    assert.deepEqual(calls, [{ action: 'delegate', ...input }]);
  });
}

test('delegate_task matches create_background_task model field names and constraints', () => {
  const { tools } = fixture();
  for (const key of Object.keys(selection)) {
    const field = tools.delegate_task.schema.shape[key];
    const reference = tools.create_background_task.schema.shape[key];
    assert.ok(field && reference, key);
    for (const value of [undefined, selection[key], '', 42, null]) {
      assert.equal(field.safeParse(value).success, reference.safeParse(value).success, key);
    }
  }
});
