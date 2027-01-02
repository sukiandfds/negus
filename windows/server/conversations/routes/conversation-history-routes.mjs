import { submissionIdOf } from "../message-identity.mjs";
import { mergedHistoryPage } from "../conversation-service.mjs";
import { randomUUID } from "node:crypto";
import { isVisibleTaskMessage } from "../content-preview.mjs";
import { isReasoningEffort } from "../../models/reasoning-efforts.mjs";
import { creatorFor } from '../../external-assistant/messages.mjs';
import { createConversationCommands } from './conversation-commands.mjs';
import { resolveConversationFile } from "../conversation-file.mjs";
import { paginationFrom, readJson, sendJson } from "../../http/request-utils.mjs";

export async function searchConversations({ conversations, museMessages }, term, archived, signal) {
  const result = await conversations.searchThreads(term, archived, signal);
  for (const id of museMessages?.search?.(term) || []) result.matches.add(id);
  for (const id of result.matches) if (conversations.isDeleted?.(id)) result.matches.delete(id);
  return result;
}

export const createConversationHistoryRoutes = options => {
  const { museMessages, conversations, execution, followUpQueue, contextManagement, media, agentConversationStore,
    employeeRuntime, roomDirectory, agentTasks, modelProviders, submissionStore, authorizeAgentThread, isEmployeeDirectBinding,
    sessionSource, readAgentSession, readOrdinarySession, pendingQuestion } = options;
  const commands = createConversationCommands(options);
  return async (request, response, url) => {
  if (url.pathname === "/api/session/file" && request.method === "GET") {
    const threadId = url.searchParams.get("threadId") || "";
    const conversationId = url.searchParams.get("conversationId") || "";
    const binding = await authorizeAgentThread({ threadId, conversationId, allowGroup: true });
    const session = binding ? await readAgentSession(binding, "all", {}) : await readOrdinarySession(threadId, "all", {});
    const file = await resolveConversationFile(session, url.searchParams.get("messageId"), url.searchParams.get("href"));
    await media.serve(request, response, media.register(file).id, { text: true });
    return true;
  }
  if (url.pathname === "/api/sessions") {
    const archived = url.searchParams.get("archived") === "1";
    const source = url.searchParams.get("source") || "all";
    const conversationId = String(url.searchParams.get("conversationId") || "").trim();
    if (conversationId && agentConversationStore) {
      const binding = await agentConversationStore.resolve({ conversationId });
      if (conversations.isDeleted?.(binding.runtimeSessionId)) { sendJson(response, []); return true; }
      if (binding.conversationKind !== "direct" && binding.conversationKind !== "group"
        && !(binding.conversationKind === "task" && agentTasks?.ownsThread(binding.runtimeSessionId))) {
        sendJson(response, { error: "该 Agent 对话不是独立单聊" }, 409);
        return true;
      }
      const read = page => readAgentSession(binding, source, page);
      const session = await (museMessages?.read ? museMessages.read(binding.runtimeSessionId, {}, read) : read({}));
      const matchesFilter = session
        && Boolean(session.archived) === archived
        && (source === "all" || session.source === source);
      if (!matchesFilter) {
        sendJson(response, []);
        return true;
      }
      const { messages, file, ...summary } = session;
      sendJson(response, [summary]);
      return true;
    }
    const search = url.searchParams.get('search')?.trim();
    if (search && Buffer.byteLength(search) > 65536) throw Object.assign(Error('搜索内容过长'), { statusCode: 400 });
    const sessions = await conversations.listSessions(source, archived);
    const groupThreadIds = new Set(roomDirectory?.threadIds?.() || []);
    const visibleSessions = sessions.filter((session) => {
      const threadId = String(session?.threadId || "").trim();
      if (!threadId) return false;
      if (employeeRuntime?.ownsThread?.(threadId)) return false;
      if (groupThreadIds.has(threadId)) return false;
      return !agentConversationStore?.findByRuntimeSession?.("codex", threadId);
    });
    if (search) {
      if (response.destroyed) return true;
      const controller = new AbortController();
      response.once('close', () => controller.abort());
      const { matches, failed } = await searchConversations(options, search, archived, controller.signal);
      if (!response.destroyed) sendJson(response, {
        ids: visibleSessions.map(row => row.threadId).filter(id => matches.has(id)), failed,
      });
      return true;
    }
    const summarize = museMessages?.summaries?.();
    sendJson(response, visibleSessions.map(({ messages, file, ...summary }) => {
      const row = agentTasks?.taskSummary?.(summary) ?? summary;
      return summarize ? summarize(row) : row;
    }));
    return true;
  }
  if (url.pathname === "/api/session" && request.method === "POST") {
    const body = await readJson(request);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (body.title !== undefined && (!title || title.length > 120)) {
      sendJson(response, { error: "标题应为 1 至 120 个字符" }, 400);
      return true;
    }
    if (body.reasoningEffort !== undefined && !isReasoningEffort(body.reasoningEffort)) {
      sendJson(response, { error: "无效的思考等级" }, 400);
      return true;
    }
    let session;
    try {
      session = await conversations.createSession(
        String(body.model || "").trim(),
        String(body.projectRoot || "").trim(),
        String(body.modelProviderId || "").trim(),
        { ...creatorFor(request.externalActor), ...(title && { title }), directoryProjectId: String(body.projectId || "").trim(),
          persistEmptyThread: true, reasoningEffort: body.reasoningEffort },
      );
    } catch (error) {
      if (!error.message?.includes("failed to migrate state DB")) throw error;
      const callId = request.creationCallId || randomUUID();
      console.error("[session/create]", callId, error);
      const message = `会话数据库迁移失败，请联系维护人员按调用编号 ${callId} 检查数据库结构和迁移记录后再创建。`;
      throw Object.assign(new Error(message), { statusCode: 500, publicWorkError: true });
    }
    options.publishThreadEvent(session.threadId, { type: "sessions_changed", threadId: session.threadId });
    sendJson(response, session, 201);
    return true;
  }
  if (url.pathname === "/api/session") {
    const threadId = url.searchParams.get("threadId") || "";
    const conversationId = url.searchParams.get("conversationId") || "";
    const source = url.searchParams.get("source") || "all";
    const messageId = url.searchParams.get("messageId");
    const pagination = messageId ? { readOnly: true } : paginationFrom(url);
    if (request.externalActor) pagination.readOnly = true;
    if (!messageId && url.searchParams.get("beforeMessageId")) pagination.beforeMessageId = url.searchParams.get("beforeMessageId");
    const binding = await authorizeAgentThread({ threadId, conversationId, allowGroup: true });
    const view = !messageId && url.searchParams.get("view") === "1";
    if (messageId && !binding) pagination.messageId = messageId;
    const requestedRevision = view ? url.searchParams.get("sourceRevision") : null;
    const revisionSource = sessionSource(binding);
    const actor = view ? Promise.resolve(agentTasks?.actorRevisionFor?.(threadId)) : null;
    const combineRevision = (revision, actorRevision) => {
      if (!revision) return null;
      const live = execution.getHistoryRevision?.(threadId);
      const failure = modelProviders?.executionRecords?.revision(threadId);
      const external = museMessages?.revision?.(threadId);
      return [revision, external && `external:${external}`, actorRevision && `actor:${actorRevision}`, live && `live:${live}`, failure && `failure:${failure}`]
        .filter(Boolean).join('|');
    };
    const readRevision = async (actorRead = agentTasks?.actorRevisionFor?.(threadId)) => {
      const [revision, attribution] = await Promise.all([revisionSource.getSourceRevision?.(threadId), actorRead]);
      return combineRevision(revision, attribution);
    };
    let currentRevision, bodyRevision;
    const initialRevision = view ? readRevision(actor).then(value => { currentRevision = value; return value; }) : null;
    const readBody = async () => {
      if (requestedRevision && await initialRevision === requestedRevision) { bodyRevision = requestedRevision; return null; }
      const read = pagination => binding
        ? view && isEmployeeDirectBinding(binding)
          ? employeeRuntime.readSession(binding.agentId, { ...pagination, readOnly: true })
          : readAgentSession(binding, source, pagination)
        : readOrdinarySession(threadId, source, pagination);
      // A page boundary can itself be a goal or one part of a queued turn.
      const supplemental = execution.supplementalMessages?.(threadId) || [];
      const merged = supplemental.length > 0 || followUpQueue?.hasBatches?.(threadId);
      const page = merged ? { readOnly: pagination.readOnly } : pagination;
      let session = await (museMessages?.read ? museMessages.read(threadId, page, read) : read(page));
      if (session && execution.completeSession) session = execution.completeSession(session,
        merged || (!session.messageLookup && pagination.before == null && !pagination.cursor && !pagination.beforeMessageId));
      if (!session) throw Object.assign(new Error("session not found"), { statusCode: 404 });
      if (museMessages && !museMessages.read) session=museMessages.decorate(threadId,session);
      if (view) bodyRevision = session.sourceRevision
        ? combineRevision(session.sourceRevision, await actor) : await initialRevision;
      if (merged) {
        const expanded = followUpQueue?.expandMessages?.(threadId, session.messages) ?? session.messages;
        const turns = new Set(expanded.map(m => m.protocolTurnId || m.turnId));
        const submitted = new Set(expanded.filter(m => m.role === "user").map(submissionIdOf));
        const extra = supplemental.filter(m => m.source !== "interrupted-steer"
          || (turns.has(m.turnId) && !submitted.has(m.submissionId)));
        session = mergedHistoryPage({ ...session, messages: [] }, [...expanded, ...extra], pagination, { visibleOnly: true, messageId });
      }
      // A reconnect can skip the dispatch event. The receipt still links the history row to its queued draft.
      const deliveries = new Map();
      for (const entry of submissionStore?.deliveryForThread?.(threadId) || []) {
        const sent = entry.result?.body?.submissionId || entry.submissionId;
        if (entry.delivery.modelSettings || sent !== entry.submissionId) deliveries.set(sent, entry);
      }
      if (deliveries.size && Array.isArray(session.messages)) session = { ...session, messages: session.messages.map(message => {
        const entry = message.role === "user" && deliveries.get(message.submissionId);
        if (!entry) return message;
        if (message.deliveryState === "failed" && entry.delivery.modelSettings)
          return { ...message, sendModelSettings: entry.delivery.modelSettings };
        return !message.queueSubmissionId && entry.submissionId !== message.submissionId
          ? { ...message, queueSubmissionId: entry.submissionId } : message;
      }) };
      if (!messageId) return session;
      const { messageLookup, ...result } = session;
      if (merged) return result;
      return { ...result, messages: session.messages.filter(message => message.id === messageId && isVisibleTaskMessage(message)) };
    };
    if (view) {
      const ready = {}, errors = {};
      const capture = (key, read) => Promise.resolve().then(read).then(value => { ready[key] = value; }, error => {
        errors[key] = { message: error.message, statusCode: error.statusCode || 500 };
      });
      const includeFocus = (!binding || isEmployeeDirectBinding(binding))
        && !agentTasks?.ownsThread?.(threadId) && options.topicRecords?.focus;
      await Promise.all([
        capture('session', readBody),
        // Same authorized snapshot for a full page, a preview and an unchanged body.
        // Read only the last durable result. Never join the inference queue.
        includeFocus && capture('focus', async () => {
          const { revision, currentId, goals } = await options.topicRecords.focus.read(threadId);
          return { threadId, revision, currentId, goals };
        }),
        capture('context', () => contextManagement.load(threadId)),
        capture('goal', async () => {
          const { goal } = await revisionSource.getGoal(threadId);
          const saved = execution.completedGoal?.(threadId);
          if (!goal) return saved ? { ...saved, cleared: true } : null;
          if (goal.status !== 'complete' || saved?.createdAt !== goal.createdAt) return goal;
          return { ...saved, ...goal };
        }),
        capture('input', () => pendingQuestion(revisionSource, threadId)),
        initialRevision,
      ]);
      if (errors.session) throw Object.assign(new Error(errors.session.message), { statusCode: errors.session.statusCode });
      const finalRevision = await readRevision();
      const changed = currentRevision !== finalRevision || (finalRevision !== null && bodyRevision !== finalRevision);
      if (changed) delete ready.context;
      if (!ready.context && ready.session) {
        const last = modelProviders?.executionRecords?.lastSuccess?.(threadId);
        if (last) ready.context = { ...contextManagement.getStatus(threadId), lastSuccessfulSettings: last };
      }
      const queue = followUpQueue.list(threadId);
      const deliveryMessages = (submissionStore?.deliveryForThread?.(threadId) || [])
        .filter(entry => !entry.delivery.answerTurnId && entry.state !== "accepted" && !entry.submissionId.startsWith("muse-")
          && !queue.some(item => item.submissionId === entry.submissionId))
        .map(entry => ({ id:entry.messageId, submissionId:entry.submissionId, createdAt:entry.createdAt,
          text:entry.delivery.text, attachments:entry.delivery.attachments, modelSettings:entry.delivery.modelSettings,
          state:entry.state, error:entry.error }));
      sendJson(response, { ...ready, status: execution.getStatus(threadId), queue,
        ...(deliveryMessages.length && { deliveryMessages }),
        sourceRevision: changed ? bodyRevision ?? null : finalRevision, historyFormatVersion: 6,
        ...(changed && { refreshBody: true }),
        ...(Object.keys(errors).length && { detailErrors: errors }) });
      return true;
    }
    const session = await readBody();
    sendJson(response, session);
    return true;
  }
  return commands(request, response, url);
  };
};
