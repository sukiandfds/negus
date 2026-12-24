import { updateConversationModel } from "../conversations/submission-model-settings.mjs";
import { sendQueuedConversation } from "../conversations/conversation-input.mjs";

// The employee runtime is initialized after its task queue.
export function queueConversations(conversations, registry, runtime) {
  const employeeThread = threadId => registry.list().find(employee => employee.mainThreadId === threadId);
  return {
    goalTarget: threadId => {
      const employee = employeeThread(threadId);
      return employee ? { source: runtime(), employee: { id: employee.id, runtime: runtime() } }
        : { source: conversations };
    },
    assertSendAvailable: (threadId, options) => {
      const employee = employeeThread(threadId);
      return employee ? runtime().assertSendAvailable(employee.id, options)
        : conversations.assertSendAvailable(threadId, options);
    },
    assertQueuedModel: (threadId, settings) => {
      if (!employeeThread(threadId)) return conversations.assertQueuedModel?.(threadId, settings);
    },
    restoreFailedModel: (threadId, confirmedUnaccepted) => {
      const employee = employeeThread(threadId);
      return employee ? runtime().restoreFailedModel(employee.id, confirmedUnaccepted) : conversations.restoreFailedModel?.(threadId, confirmedUnaccepted);
    },
    findSession: (threadId, scope, options) => {
      const employee = employeeThread(threadId);
      return employee ? runtime().readSession(employee.id, options) : conversations.findSession(threadId, scope, options);
    },
    steerMessage: async (threadId, turnId, text, attachments, requestId) => {

      const employee = employeeThread(threadId);
      return employee
        ? runtime().sendMessage({ employeeId: employee.id, text, attachments, requestId })
        : conversations.steerMessage(threadId, turnId, text, attachments, requestId);
    },
    sendMessage: async (threadId, text, attachments, requestId) => {
      const employee = employeeThread(threadId);
      return employee ? runtime().sendMessage({ employeeId: employee.id, text, attachments, requestId })
        : sendQueuedConversation(conversations,threadId,text,attachments,requestId);
    },
    updateModel: async (threadId, model, settings = {}) => {
      const employee = employeeThread(threadId);
      return employee
        ? updateConversationModel({ employee: { id: employee.id, runtime: runtime() } }, threadId, { model, reasoningEffort: settings.reasoningEffort }, settings)
        : conversations.updateModel(threadId, model, settings);
    },
    updateReasoningEffort: async (threadId, reasoningEffort, options) => {
      const employee = employeeThread(threadId);
      return employee
        ? runtime().updateModelSettings(employee.id, { reasoningEffort })
        : conversations.updateReasoningEffort(threadId, reasoningEffort, options);
    },
  };
}
