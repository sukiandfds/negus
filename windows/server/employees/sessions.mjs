import { qualifyModel } from "../models/provider-sessions.mjs";
import { clean, statusError } from "../models/model-provider-config.mjs";
import { nativeThreadId, routeForEmployee } from "./employee-model.mjs";
import { messagesFromTurns } from "../conversations/codex-thread-history.mjs";
import { withModelFailures } from "../models/model-execution-records.mjs";
import { readDirectHistory } from "../conversations/conversation-provider-handoff.mjs";

export const publicMessage = ({ id, role, text, blocks, turnId, itemId, createdAt }) => ({
  id: clean(id, 240),
  role: role === "user" ? "user" : "assistant",
  text: String(text || ""),
  ...(Array.isArray(blocks) && blocks.length ? { blocks } : {}),
  ...(turnId ? { turnId: clean(turnId, 160) } : {}),
  ...(itemId ? { itemId: clean(itemId, 160) } : {}),
  createdAt: createdAt || new Date().toISOString(),
});

export const activeSegment = employee => ({ threadId: nativeThreadId(employee), providerId: routeForEmployee(employee).modelProviderId });

export function employeeSessions({
  registry, latency, conversationStore, projectRoot, readHistory, readSavedHistory, readRevision, records,
  registerMedia, registerSession, statusFor, ensureOpen, clientForThread, freshThreads, threadEmployees,
}) {
  const directHistory = (employee, page) => {
    const active = activeSegment(employee);
    // Old imports may reference segments outside this employee's registered thread chain.
    const predecessors = new Set([employee.mainThreadId, ...(employee.runtimeThreadIds || [])]);
    predecessors.delete(active.threadId);
    const segments = employee.historySegments.filter(segment => predecessors.has(segment.threadId));
    return readDirectHistory(readSavedHistory, segments, active, "all", page);
  };

  const readNativeMessages = async (threadId, employeeId) => {
    const runtimeClient = await clientForThread(threadId, registry.require(employeeId));
    const result = await runtimeClient.request("thread/read", { threadId, includeTurns: true });
    return messagesFromTurns(result?.thread?.turns, registerMedia)
      .filter((message) => message.role === "user" || message.role === "assistant");
  };

  const sessionFor = async (employeeId, creator) => {
    const { employee, binding, threadId } = await ensureOpen(employeeId, creator);
    const current = registry.require(employeeId);
    let messages = current.historySegments?.length ? (await directHistory(current))?.messages || []
      : await conversationStore.readMessages(binding.conversationId);
    if (!messages.length) messages = await readNativeMessages(threadId, employeeId).catch(error => {
      if (latency && !/no persisted turns|not found|no rollout/i.test(error.message)) {
        const trace = latency.begin({thread:threadId,employee:employeeId,conversation:binding.conversationId,
          submission:crypto.randomUUID(),origin:'diagnostic'});
        latency.stage(trace,'history_error',{status:error.code || 'read_failed'});
      }
      return [];
    });
    return {
      employee: registry.get(employee.id),
      project: {
        key: employee.projectKey,
        root: employee.projectRoot,
        runtime: employee.runtimeKind,
      },
      conversation: {
        ...current.mainCreator,
        id: binding.conversationId,
        kind: "main",
        runtimeKind: binding.runtimeKind,
        runtimeSessionId: binding.runtimeSessionId,
        threadId: binding.runtimeKind === "codex" ? binding.runtimeSessionId : null,
      },
      status: statusFor(employee.id),
      messages: messages.filter(message => message.role !== "system").map(publicMessage),
    };
  };

  const readSession = async (employeeId, pagination = {}) => {
    const { readOnly, ...page } = pagination;
    const opened = readOnly ? null : await ensureOpen(employeeId);
    const employee = opened?.employee || registry.require(employeeId);
    const binding = opened?.binding || conversationStore.findByAgentKind?.(employee.id, "direct");
    const threadId = readOnly ? clean(employee.mainThreadId, 120) : binding?.runtimeSessionId;
    if (!threadId || binding?.runtimeSessionId !== threadId) throw statusError("员工对话记录不存在", 404);
    const recent = page.before === undefined && page.cursor === undefined && !page.beforeMessageId;
    const attempts = records?.list(threadId);
    const allowEmpty = freshThreads.has(threadId) || attempts?.some(row => row.state === 'failed' && row.text !== undefined);
    let session;
    try {
      session = employee.historySegments?.length ? await directHistory(employee, page)
        : await (readOnly ? readSavedHistory : readHistory)(routeForEmployee(employee).modelProviderId, nativeThreadId(employee), "all", page);
    } catch (error) {
      if (!recent || !allowEmpty
        || !/no persisted turns|not found|no rollout/i.test(error.message)) throw error;
    }
    if (!session && recent && allowEmpty)
      session = { messages: [], hasMore: false };
    if (!session) throw statusError("员工对话记录不存在", 404);
    const turns = new Set(session.messages.filter(message => message.role === "user").map(message => message.turnId));
    const notices = turns.size && employee.runtimeThreadIds?.length
      ? new Map((await conversationStore.readMessages(binding.conversationId))
        .filter(message => message.source === "employee-model-switch" && turns.has(message.turnId))
        .map(message => [message.turnId, message]))
      : new Map();
    return withModelFailures({
      ...session,
      ...employee.mainCreator,
      threadId,
      modelProviderId: routeForEmployee(employee).modelProviderId,
      messages: session.messages.map(message => {
        const notice = message.role === "user" && notices.get(message.turnId);
        return notice && message.submissionId === notice.submissionId ? { ...message, modelSwitch: notice.text } : message;
      }),
      title: employee.conversationTitle || session.title || `${employee.name} · 主对话`,
      archived: employee.conversationArchived === true,
      conversationKind: "direct",
      conversationId: binding.conversationId,
    }, attempts, { recent, switchModel: row => {
      const pending = employee.pendingModelSettings;
      const selected = pending || employee;
      if (!(employee.modelSwitchPending || pending && pending.modelProviderId !== employee.modelProviderId)
        || row.modelProviderId !== selected.modelProviderId || row.model !== selected.model) return "";
      return qualifyModel(selected.modelProviderId, selected.model);
    } });
  };

  const withEmployeeThread = async (employeeId, operation) => {
    const { threadId, employee } = await ensureOpen(employeeId);
    return operation({ threadId, employee, runtimeClient: await clientForThread(threadId, employee) });
  };
  const requestThread = (employeeId, method, params = {}) => withEmployeeThread(
    employeeId,
    ({ threadId, runtimeClient }) => runtimeClient.request(method, { threadId, ...params }),
  );

  const renameSession = async (employeeId, name) => {
    const normalized = clean(name, 240);
    if (!normalized) throw statusError("对话名称不能为空", 400);
    await requestThread(employeeId, "thread/name/set", { name: normalized });
    await registry.setConversationTitle(employeeId, normalized);
    return readSession(employeeId, { limit: 0 });
  };

  const restoreArchivedThread = async (employeeId, { threadId, runtimeClient }) => {
    await runtimeClient.request("thread/unarchive", { threadId });
    await registry.setConversationArchived(employeeId, false);
  };

  const unarchiveSession = async (employeeId) => {
    await withEmployeeThread(employeeId, thread => restoreArchivedThread(employeeId, thread));
    return readSession(employeeId, { limit: 0 });
  };

  const reviewSession = (employeeId) => requestThread(employeeId, "review/start");

  const forkSession = async (employeeId, lastTurnId, ...attribution) => {
    if (!clean(lastTurnId, 160)) throw statusError("请选择一个已完成的对话位置再继续", 400);
    if (!registerSession) throw statusError("分支登记服务未连接", 503);
    return withEmployeeThread(employeeId, async ({ threadId, employee, runtimeClient }) => {
      const result = await runtimeClient.request("thread/fork", {
        threadId,
        lastTurnId: clean(lastTurnId, 160),
        cwd: clean(employee.projectRoot, 400) || projectRoot,
      });
      const fork = result?.thread;
      if (!fork?.id) throw new Error("Codex 未返回新的分支会话");
      const route = routeForEmployee(employee);
      const model = fork.model || route.model;
      return registerSession({
        threadId: clean(fork.id, 120),
        source: "codex",
        title: clean(fork.name, 240) || `${employee.name} · 分支`,
        updatedAt: new Date().toISOString(),
        messageCount: null,
        latestUser: "",
        latestAssistant: "",
        archived: false,
        archivable: true,
        conversationKind: "standard",
        readOnly: false,
        forkedFromId: threadId,
        cwd: fork.cwd || employee.projectRoot,
      }, route.modelProviderId, qualifyModel(route.modelProviderId, model), ...attribution);
    });
  };

  const getPanelHistoryInfo = async employeeId => {
    const employee = registry.require(employeeId);
    if (employee.historySegments?.length) return directHistory(employee, { metadataOnly: true });
    return readSavedHistory?.(routeForEmployee(employee).modelProviderId, nativeThreadId(employee), "all", { metadataOnly: true });
  };

  return {
    open: sessionFor,
    readSession,
    getPanelHistoryInfo,
    copyHistory: async employeeId => {
      const employee = registry.require(employeeId);
      const history = await getPanelHistoryInfo(employeeId);
      if (history) return history;
      const binding = conversationStore.findByAgentKind(employeeId, "direct");
      return { cwd: employee.projectRoot, messages: await conversationStore.readMessages(binding.conversationId) };
    },
    getSourceRevision: (threadId) => {
      const employee = registry.require(threadEmployees.get(threadId));
      return employee.historySegments?.length ? directHistory(employee, { metadataOnly: true }).then(info => info?.sourceRevision)
        : readRevision(routeForEmployee(employee).modelProviderId, nativeThreadId(employee));
    },
    renameSession,
    forkSession,
    revertSession: (employeeId, beforeTurnId) => requestThread(employeeId, "thread/revert", { beforeTurnId }),
    restoreArchivedThread,
    unarchiveSession,
    reviewSession,
  };
}
