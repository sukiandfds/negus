import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { registerModelTools } from '../server/external-assistant/model-tools.mjs';
import { createConversationSettingsRoutes } from '../server/conversations/routes/conversation-settings-routes.mjs';

test('MCP model get and set preserve channel details without changing stored or routed names', async () => {
  const current = { model:'alpha', modelProviderId:'ccswitch_a', reasoningEffort:'high' };
  const next = { model:'beta', modelProviderId:'ccswitch_b', reasoningEffort:'medium' };
  const success = { ...current, providerName:'Channel A' };
  const stored = { ...success, model:'ccswitch_a::alpha' };
  const conversations = {
    getModelSelection: async () => ({
      threadId:'t', current:{ ...current, model:'ccswitch_a::alpha' },
      next:{ ...next, model:'ccswitch_b::beta' }, lastSuccessfulSettings:stored,
    }),
    updateModel: async (id, model) => {
      assert.equal(model, 'ccswitch_b::beta');
      return { threadId:id };
    },
  };
  const conversationRoutes = createConversationSettingsRoutes({
    conversations, execution:{ getStatus:()=>({ active:false }) },
    authorizeAgentThread:async()=>null, isEmployeeDirectBinding:()=>false,
    followUpQueue:{ withThreadLock:(_, run)=>run() }, publishThreadEvent:()=>{},
    modelProviders:{ modelEvents:{ record:async()=>{} } },
  });
  const tools = {};
  registerModelTools({
    deps:{ conversationRoutes }, conversations, id:z.string(),
    thread:()=>({ threadId:'t' }), register:(name, _, schema, run)=>{ tools[name]=run; },
  });
  const project = { projectId:'p' };
  const read = await tools.conversation_model_get({ thread:'t' }, project);
  const changed = await tools.conversation_model_set(
    { thread:'t', model:next.model, modelProviderId:next.modelProviderId, effort:'medium' },
    project, null, { callId:'call', checkGrant:async()=>{} },
  );
  assert.equal(changed.state, 'pending_application');
  for (const result of [read, changed]) {
    assert.deepEqual(result.current, current);
    assert.deepEqual(result.next, next);
    assert.deepEqual(result.lastSuccessfulSettings, success);
  }
  assert.equal(stored.model, 'ccswitch_a::alpha');
});
