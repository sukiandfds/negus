import { readAttributedSession } from '../../tasks/task-attribution.mjs';
import { publicUserInputRequest } from "../../execution/protocol.mjs";
import { nativeCodexRoutes } from '../../execution/native-codex.mjs';
import { statusPanelRoute } from '../../status-panel/route.mjs';
import { createConversationMessageRoutes } from "./conversation-message-routes.mjs";
import { createConversationHistoryRoutes } from "./conversation-history-routes.mjs";
import { createConversationSettingsRoutes } from "./conversation-settings-routes.mjs";
import { createConversationInteractionRoutes } from "./conversation-interaction-routes.mjs";

const publicAttachment = ({ id, name, mimeType, url, width, height, readStatus, readError }) => ({
  id,
  name,
  mimeType,
  url,
  ...(Number.isSafeInteger(width) && Number.isSafeInteger(height) ? { width, height } : {}),
  ...(readStatus ? { readStatus } : {}),
  ...(readError ? { readError } : {}),
});

export const createConversationRoutes = ({
  projectRoot, artifacts, topicRecords, employeeProjectDirectory, museMessages, conversations, execution, followUpQueue, contextManagement, media, submissionStore,
  broadcast = () => {}, publishThreadEvent = (_threadId, event) => broadcast(event), agentConversationStore,
  employeeRuntime, roomDirectory, modelProviders, agentTasks, readAutomations, latency,
}) => {
  const authorizeAgentThread = async ({ threadId, conversationId, allowGroup = false }) => {
    if (conversations.isDeleted?.(threadId)) throw Object.assign(Error('对话已删除'),{statusCode:404});
    if (!agentConversationStore) return null;
    const cleanThreadId = String(threadId || "").trim();
    const cleanConversationId = String(conversationId || "").trim();
    if (employeeRuntime?.isRuntimeThread?.(cleanThreadId)) {
      throw Object.assign(new Error("请通过员工主对话访问该记录"), { statusCode: 404 });
    }
    const boundByThread = cleanThreadId
      ? agentConversationStore.findByRuntimeSession?.("codex", cleanThreadId)
      : null;
    if (!cleanConversationId && boundByThread) {
      throw Object.assign(new Error("conversationId is required for an Agent conversation"), { statusCode: 409 });
    }
    if (!cleanConversationId && !boundByThread) return null;
    const binding = cleanConversationId
      ? await agentConversationStore.resolve({ conversationId: cleanConversationId })
      : boundByThread;
    const allowed = binding.runtimeSessionId === cleanThreadId;
    if (!allowed) throw Object.assign(new Error("conversationId 与 threadId 不匹配"), { statusCode: 409 });
    if (employeeRuntime?.ownsThread?.(cleanThreadId) && isEmployeeDirectBinding({ ...binding, runtimeSessionId: cleanThreadId })) return binding;
    if (binding.conversationKind === "group" && allowGroup) return binding;
    if (binding.conversationKind === "task" && agentTasks?.ownsThread(cleanThreadId)) return binding;
    if (binding.conversationKind !== "direct") {
      throw Object.assign(new Error("Agent 单聊尚未绑定独立 Thread"), { statusCode: 409 });
    }
    return binding;
  };

  const isEmployeeDirectBinding = (binding) => Boolean(
    binding?.conversationKind === "direct"
      && binding?.agentId
      && employeeRuntime?.supportsEmployee?.(binding.agentId)
      && employeeRuntime?.ownsConversation?.(binding),
  );
  const sessionSource = (binding) => isEmployeeDirectBinding(binding) ? employeeRuntime : conversations;

  const readOrdinarySession = (threadId, source, pagination) =>
    readAttributedSession(conversations, agentTasks, threadId, source, pagination);

  const readAgentSession = async (binding, source, pagination) => {
    if (isEmployeeDirectBinding(binding)) return employeeRuntime.readSession(binding.agentId, pagination);
    const { runtimeSessionId, conversationKind, conversationId } = binding;
    if (conversationKind === "group") {
      const session = await conversations.findSession(runtimeSessionId, source, pagination);
      return session ? { ...session, conversationKind, readOnly: true, conversationId } : null;
    }
    return readAttributedSession(conversations, agentTasks, runtimeSessionId, source, pagination, conversationKind);
  };

  const context = { projectRoot, artifacts, topicRecords, employeeProjectDirectory, latency, museMessages, conversations, execution, followUpQueue, contextManagement, media, submissionStore, publishThreadEvent, agentConversationStore, employeeRuntime, roomDirectory, modelProviders, agentTasks, authorizeAgentThread, isEmployeeDirectBinding, sessionSource, readAgentSession, readOrdinarySession, publicUserInputRequest, publicAttachment };
  context.messageRoute = createConversationMessageRoutes(context);
  context.pendingQuestion = async (source, id) => execution.questions
    ? execution.questions.get(id) || null
    : publicUserInputRequest(await source.getPendingUserInput(id));
  const routes = [
    statusPanelRoute({ ...context, readAutomations }),
    context.messageRoute,
    createConversationHistoryRoutes(context),
    nativeCodexRoutes(context),
    createConversationSettingsRoutes(context),
    createConversationInteractionRoutes(context),
  ];
  return async (request, response, url) => {
    for (const route of routes) if (await route(request, response, url)) return true;
    return false;
  };
};
