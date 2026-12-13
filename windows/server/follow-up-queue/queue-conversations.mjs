import { sendQueuedConversation } from "../conversations/conversation-input.mjs";

// The employee runtime is initialized after its task queue.
export function queueConversations(conversations, registry, runtime) {
  const employeeThread = threadId => registry.list().find(employee => employee.mainThreadId === threadId);
  return {
    assertSendAvailable: (threadId, options) => {
      const employee = employeeThread(threadId);
      return employee ? runtime().assertSendAvailable(employee.id, options)
        : conversations.assertSendAvailable(threadId, options);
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
        ? runtime().updateModelSettings(employee.id, { model, reasoningEffort: settings.reasoningEffort })
        : conversations.updateModel(threadId, model, settings);
    },
    updateReasoningEffort: async (threadId, reasoningEffort) => {
      const employee = employeeThread(threadId);
      return employee
        ? runtime().updateModelSettings(employee.id, { reasoningEffort })
        : conversations.updateReasoningEffort(threadId, reasoningEffort);
    },
  };
}
