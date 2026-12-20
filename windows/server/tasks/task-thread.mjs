import { taskModelSettings } from "./task-startup.mjs";
import { createHash } from 'node:crypto';
import { backgroundToolConfig, executionPolicy, turnExecutionPolicy } from '../execution/execution-policy.mjs';
import { conversationPrompt, workerInstructions } from '../conversations/conversation-prompt.mjs';

export const handoffConversationId = (sourceId, requestId) =>
  `handoff-${createHash('sha256').update(`${sourceId}:${requestId}`).digest('hex').slice(0, 32)}`;

export function bindTaskThread(bindings, task, overrides = {}) {
  return bindings.bindRuntime({
    conversationId: task.conversationId, agentId: task.agentId, runtimeKind: 'codex',
    runtimeSessionId: task.runtime?.threadId, conversationKind: 'task', title: task.title, ...overrides,
  });
}

// Register the provider route before binding an employee or room to this thread.
export async function registerTaskThread({ task, threadId, actor, modelProviderId, cwd, providerForThread, registerSession, bindings, bindingScope }) {
  if (!registerSession) throw Error("后台任务登记服务未连接");
  const model = actor.model || "";
  if (!await providerForThread(threadId)) await registerSession({
    threadId, source: "codex", title: task.title, cwd, updatedAt: task.createdAt, archived: false, conversationKind: "task",
  }, modelProviderId, modelProviderId !== "current" && model && !model.includes("::") ? modelProviderId + "::" + model : model,
  { createdBy: "assistant", reasoningEffort: actor.reasoningEffort || "" });
  if (bindings) await bindTaskThread(bindings, task, { agentId: actor.id, runtimeSessionId: threadId, ...bindingScope });
}

export const taskThreadOptions = (policy, developerInstructions, config, model) =>
  ({ ...policy, developerInstructions, config, ...(model ? { model } : {}) });

// Existing task threads resume with the employee and tool set selected by the original task.
export function taskConversationOptions({ thread, task, binding, registry, tools, instructions, museMessages, backgroundConversationMcp }) {
  const agentId = task?.agentId || binding?.agentId;
  const employee = agentId && registry.require(agentId);
  const config = task?.background
    ? { ...backgroundToolConfig, ...backgroundConversationMcp?.(thread, task, employee) }
    : tools.config(`conversation:${thread.id}`);
  const developerInstructions = employee ? instructions(employee, task) : conversationPrompt('', workerInstructions);
  const effort = (task?.background && taskModelSettings(task).reasoningEffort) || employee?.reasoningEffort;
  return {
    reloadToolsWhenIdle: Boolean(config['mcp_servers.negus']),
    resume: { ...executionPolicy, developerInstructions, config },
    turn: {
      ...turnExecutionPolicy, developerInstructions, ...(effort && { effort }),
      ...(employee && { cwd: binding?.executionRoot || employee.projectRoot }),
      ...(task?.kind === 'assistant' && { additionalContext: museMessages.turnContext(thread.id) }),
    },
  };
}
