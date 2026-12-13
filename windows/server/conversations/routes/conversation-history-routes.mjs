import { creatorFor } from '../../external-assistant/messages.mjs';
import { createConversationCommands } from './conversation-commands.mjs';
import { randomUUID } from 'node:crypto';
import { resolveConversationFile } from "../conversation-file.mjs";
import { paginationFrom, readJson, sendJson } from "../../http/request-utils.mjs";

export async function searchConversations({ conversations, museMessages }, term, archived, signal) {
  const result = await conversations.searchThreads(term, archived, signal);
  for (const id of museMessages?.search?.(term) || []) result.matches.add(id);
  return result;
}

export const createConversationHistoryRoutes = options => {
  const { museMessages, conversations, execution, followUpQueue, contextManagement, media, agentConversationStore,
    employeeRuntime, roomDirectory, agentTasks, modelProviders, authorizeAgentThread, isEmployeeDirectBinding,
    sessionSource, readAgentSession, readOrdinarySession, publicUserInputRequest } = options;
  const commands = createConversationCommands(options);
  const detailReads = new Map();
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
    sendJson(response, visibleSessions.map(({ messages, file, ...summary }) => summarize ? summarize(summary) : summary));
    return true;
  }
  if (url.pathname === "/api/session" && request.method === "POST") {
    const body = await readJson(request);
    const session = await conversations.createSession(
      String(body.model || "").trim(),
      String(body.projectRoot || "").trim(),
      String(body.modelProviderId || "").trim(),
      { ...creatorFor(request.externalActor), persistEmptyThread: true },
    );
    options.publishThreadEvent(session.threadId, { type: "sessions_changed", threadId: session.threadId });
    sendJson(response, session, 201);
    return true;
  }
  if (url.pathname === "/api/session") {
    const threadId = url.searchParams.get("threadId") || "";
    const conversationId = url.searchParams.get("conversationId") || "";
    const source = url.searchParams.get("source") || "all";
    const pagination = paginationFrom(url);
    if (request.externalActor) pagination.readOnly = true;
    if (url.searchParams.get("beforeMessageId")) pagination.beforeMessageId = url.searchParams.get("beforeMessageId");
    const binding = await authorizeAgentThread({ threadId, conversationId, allowGroup: true });
    const view = url.searchParams.get("view") === "1";
    const continuation = url.searchParams.get('details');
    if (view && continuation) {
      const read = detailReads.get(continuation);
      if (!read || read.threadId !== threadId || read.conversationId !== conversationId) {
        throw Object.assign(new Error("详情读取已过期，请刷新对话"), { statusCode: 409 });
      }
      const result = await (read.settled ? read.result() : read.promise);
      detailReads.delete(continuation);
      sendJson(response, result);
      return true;
    }
    let timer;
    const budget = view ? new Promise(resolve => { timer = setTimeout(() => resolve(false), 120); }) : null;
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
      let session = await (museMessages?.read ? museMessages.read(threadId,pagination,read) : read(pagination));
      if (session && execution.completeSession) session = execution.completeSession(session,
        !url.searchParams.has("before") && !url.searchParams.has("cursor") && !url.searchParams.has("beforeMessageId"));
      if (!session) throw Object.assign(new Error("session not found"), { statusCode: 404 });
      if (museMessages && !museMessages.read) session=museMessages.decorate(threadId,session);
      if (view) bodyRevision = session.sourceRevision
        ? combineRevision(session.sourceRevision, await actor) : await initialRevision;
      return session;
    };
    if (view) {
      const ready = {}, errors = {};
      const capture = (key, read) => Promise.resolve().then(read).then(value => { ready[key] = value; }, error => {
        errors[key] = { message: error.message, statusCode: error.statusCode || 500 };
      });
      const complete = Promise.all([
        capture('session', readBody),
        capture('context', () => contextManagement.load(threadId)),
        capture('goal', async () => (await revisionSource.getGoal(threadId)).goal),
        capture('input', async () => publicUserInputRequest(await revisionSource.getPendingUserInput(threadId))),
        initialRevision,
      ]);
      const snapshot = (refreshBody = false, verified = false) => {
        if (errors.session) throw Object.assign(new Error(errors.session.message), { statusCode: errors.session.statusCode });
        const fields = { ...ready };
        if (refreshBody) { if (!fields.session) delete fields.session; delete fields.context; }
        // A locally validated body can ship while the independent version lookup is slow.
        if (!verified && (currentRevision === undefined || (bodyRevision !== undefined && currentRevision !== bodyRevision))) delete fields.context;
        return { ...fields, status: execution.getStatus(threadId), queue: followUpQueue.list(threadId),
          sourceRevision: currentRevision === null ? null : bodyRevision ?? null, historyFormatVersion: 5,
          ...(refreshBody ? { refreshBody: true } : {}),
          ...(Object.keys(errors).length ? { detailErrors: { ...errors } } : {}) };
      };
      const result = async () => {
        const finalRevision = await readRevision();
        const changed = currentRevision !== finalRevision || (finalRevision !== null && bodyRevision !== finalRevision);
        return { ...snapshot(changed, true), sourceRevision: changed ? bodyRevision ?? null : finalRevision };
      };
      const full = complete.then(result);
      void full.catch(() => {});
      let finished;
      try { finished = await Promise.race([full, budget]); } finally { clearTimeout(timer); }
      if (finished !== false) { sendJson(response, finished); return true; }
      const token = randomUUID();
      const read = { threadId, conversationId, promise: full, result, settled: false };
      detailReads.set(token, read);
      void full.then(() => { read.settled = true; }, () => { read.settled = true; });
      const expiry = setTimeout(() => detailReads.delete(token), 60000);
      expiry.unref?.();
      sendJson(response, { ...snapshot(), details: token });
      return true;
    }
    const session = await readBody();
    sendJson(response, session);
    return true;
  }
  return commands(request, response, url);
  };
};
