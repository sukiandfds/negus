import { transferConversationThread } from '../conversations/conversation-provider-handoff.mjs';
import { executionPolicy } from '../execution/execution-policy.mjs';
import { conversationPrompt } from '../conversations/conversation-prompt.mjs';

export async function migrateGroupAgentThread({
  agent, room, modelProviders, clientFor, transferThread = transferConversationThread,
}) {
  const pending = agent?.pendingModelSettings;
  if (!agent?.threadId || !pending || !modelProviders) return agent;
  try {
    const route = modelProviders.resolveRoute({
      modelProviderId: pending.modelProviderId,
      model: pending.model,
    });
    const targetAgent = { ...agent, ...pending, modelProviderId: route.modelProviderId, model: route.model };
    const sourceClient = await clientFor(agent);
    const targetClient = await clientFor(targetAgent);
    await transferThread({
      source: sourceClient,
      target: targetClient,
      providers: modelProviders,
      threadId: agent.threadId,
      route,
      reasoningEffort: pending.reasoningEffort,
      config: pending.reasoningEffort ? { model_reasoning_effort: pending.reasoningEffort } : {},
      instructions: conversationPrompt(agent.instructions),
      policy: executionPolicy,
    });
    await room.updateAgent(agent.id, {
      modelProviderId: route.modelProviderId,
      model: route.model,
      reasoningEffort: pending.reasoningEffort || '',
      modelSelectionSource: pending.modelSelectionSource === 'explicit' ? 'explicit' : 'default',
      pendingModelSettings: null,
    });
    return room.getAgent(agent.id) || targetAgent;
  } catch (error) {
    logMigrationFailure(agent, error);
    return agent;
  }
}

const logMigrationFailure = (agent, error) => {
  console.warn(JSON.stringify({
    scope: 'group-provider-migration',
    agentId: agent?.id || '',
    threadId: agent?.threadId || '',
    event: 'failed',
    error: error instanceof Error ? error.message : String(error),
  }));
};
