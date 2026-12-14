import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createProviderModels } from '../../windows/server/conversations/provider-models.mjs';
import { createConversationSettingsRoutes } from '../../windows/server/conversations/routes/conversation-settings-routes.mjs';

registerHooks({ resolve(name, context, next) {
  if (name.endsWith('/hooks/useModels')) return {
    shortCircuit: true, url: 'data:text/javascript,export const useModels=()=>({models:[]})',
  };
  if (name.startsWith('.') && existsSync(new URL(name + '.ts', context.parentURL))) return next(name + '.ts', context);
  return next(name, context);
} });
globalThis.window = { location: { search: '?agent=employee' } };
const { useConversationModel } = await import('../shared/features/conversations/hooks/useConversationModel.ts');
const { useConversationDelivery } = await import('../shared/features/conversations/hooks/useConversationDelivery.ts');
const { modelApi } = await import('../shared/features/models/data/modelApi.ts');

const original = 'gpt-6.2-sol';
const other = 'default::gpt-6.3-astra';
function setup(kind, defaultModel, choice) {
  window.location.search = kind === 'task' ? '?agent=employee' : '';
  const defaults = { providerId: 'default', model: defaultModel, effort: 'medium', archivedProviderIds: [] };
  window.localStorage = { getItem: key => key.includes('model-defaults') ? JSON.stringify({ version: 1, value: defaults }) : null };
  const session = { conversationKind: kind, threadId: 't', modelProviderId: 'vip', model: original, messages: [] };
  const state = { session, executionStatus: { active: false } };
  const selection = {
    selectedId: 't', selectedIdRef: { current: 't' }, session, store: { synced: new Set(['t']), get: () => state },
    addOptimisticMessage: (_, row) => session.messages.push(row),
    updateOptimisticMessage: (_, id, patch) => Object.assign(session.messages.find(row => row.id === id), patch),
    loadSession: async () => {},
  };
  const sent = [], updates = [], errors = [];
  const execution = { sendMessage: async (text, files, submission, threadId) => {
    sent.push([threadId, text]);
    return { outcome: 'accepted', result: { threadId, turnId: 'turn' } };
  } };
  const catalog = { updateSessionSummary() {} };
  let model, delivery;
  function App() {
    model = useConversationModel(selection, catalog, { ready: true, status: { threadId: 't' }, markSubmitted() {} },
      state.executionStatus, { current: null }, 'scope');
    if (choice && !model.draftSettingsRef.current.has('t')) void model.controls.changeModel(choice);
    delivery = useConversationDelivery(selection, catalog, execution, model, async id => id, 'scope');
    return null;
  }
  renderToStaticMarkup(createElement(App));
  const providers = createProviderModels({
    ready: async () => {}, index: { owner: () => 'vip', routes: {} },
    providers: { resolveRoute: ({ model }) => ({ modelProviderId: model.split('::')[0] }) },
  });
  const route = createConversationSettingsRoutes({
    authorizeAgentThread: async () => ({ conversationKind: kind }), isEmployeeDirectBinding: () => false,
    execution: { getStatus: () => state.executionStatus }, followUpQueue: { withThreadLock: (_, run) => run() },
    publishThreadEvent() {},
    conversations: { updateModel(id, key, options) {
      updates.push([key, options.allowProviderSwitch]);
      if (kind === 'task') return providers.updateModel(id, key, options);
      return { threadId: id, reasoningEffort: options.reasoningEffort };
    } },
  });
  modelApi.update = async (threadId, model, signal, reasoningEffort) => {
    const request = Object.assign([Buffer.from(JSON.stringify({ threadId, model, reasoningEffort }))], { method: 'POST' });
    let result;
    await route(request, { writeHead() {}, end(body) { result = JSON.parse(body); } }, { pathname: '/api/session/model' }).catch(error => {
      errors.push(error.statusCode);
      throw error;
    });
    return result;
  };
  return { model, sent, updates, errors, session, send: () => delivery.sendDirectMessage('停止任务') };
}

for (const name of [original, 'gpt-6.3-astra']) {
  test('task keeps vip with default ' + name, async () => {
    const app = setup('task', name);
    assert.equal(await app.model.prepareSend(), 't');
    assert.equal(await app.send(), true, app.session.messages[0].deliveryError);
    assert.deepEqual(app.updates, []);
    assert.deepEqual(app.sent, [['t', '停止任务']]);
    assert.equal(app.model.visibleModel, 'vip::' + original);
  });
}

test('explicit task switch reaches original 409 guard', async () => {
  const app = setup('task', original, other);
  assert.equal(await app.model.prepareSend(), 't');
  assert.equal(await app.send(), false);
  assert.deepEqual(app.updates, [[other, false]]);
  assert.equal(app.session.messages[0].deliveryError, '任务对话须使用原渠道');
  assert.deepEqual(app.errors, [409]);
  assert.deepEqual(app.sent, []);
});

test('ordinary explicit choice still commits before sending', async () => {
  const app = setup('ordinary', original, other);
  assert.equal(app.model.crossProvider, true);
  assert.equal(await app.send(), true);
  assert.deepEqual(app.updates, [[other, true]]);
  assert.equal(app.sent.length, 1);
});
