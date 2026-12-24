import path from "node:path";
import os from "node:os";
import { clean, statusError, CURRENT_MODEL_PROVIDER_ID } from "../models/model-provider-config.mjs";
import { clearEarlyEvents } from "../execution/early-events.mjs";
import { executionPolicy } from "../execution/execution-policy.mjs";
import { startConversationThread, resumeConversationThread, interruptTurn } from "../execution/protocol.mjs";
import { unloadIdleThread } from "../conversations/native-resume.mjs";
import { topicWriter } from "../status-panel/topics.mjs";
import { requestThreadGoal } from "../goals/thread-goal-objective.mjs";
import { createAppServerClient } from "../execution/app-server-client.mjs";
import { nativeThreadId, routeForEmployee } from "./employee-model.mjs";
import { conversationPrompt } from "../conversations/conversation-prompt.mjs";
import { employeeEvents, idleStatus } from "./events.mjs";
import { employeeSessions } from "./sessions.mjs";
import { employeeModels } from "./models.mjs";
import { employeeSender } from "./send.mjs";

export const createEmployeeRuntimeService = ({
  registry, latency,
  conversationStore,
  readHistory,
  readSavedHistory = readHistory,
  readRuntimeContext,
  readRevision,
  projectRoot,
  broadcast = () => {},
  topicRecords = topicWriter(projectRoot, (threadId, version) => broadcast({ type: "topic_updated", threadId, version })),
  growthService = null,
  taskService = null,
  execution = null,
  onTurnCompleted = null,
  onContextProtocolMessage,
  client = null,
  modelProviders = null,
  registerSession,
  registerMedia = () => null,
}) => {
  const defaultClient = client || createAppServerClient();
  const ownsDefaultClient = !client;
  const threadEmployees = new Map();
  const threadClients = new Map();
  const freshThreads = new Map();
  const taskConfiguredClients = new Map();
  const openPromises = new Map();
  const sendLocks = new Map();
  const modelChanges = new Map();
  const nativeThreads = new Map();
  const records = modelProviders?.executionRecords;

  const events = employeeEvents({ latency,
    registry, conversationStore, execution, topicRecords, broadcast, onTurnCompleted, onContextProtocolMessage, records,
    defaultClient, threadClients, threadEmployees, nativeThreads, sendLocks, freshThreads,
  });
  const { statusFor, publishStatus, subscribeClient } = events;

  const clientForRoute = async route => {
    if (!modelProviders) return defaultClient;
    const runtimeClient = await modelProviders.getClient(route);
    subscribeClient(runtimeClient);
    return runtimeClient;
  };

  const scopedClient = (client, threadId) => ({
    nativeClient: client,
    request: (method, params, options) => client.request(method, { ...params, threadId }, options),
    probe: (method, params, options) => (client.probe || client.request).call(client, method, { ...params, threadId }, options),
    getPendingUserInput: () => client.getPendingUserInput?.(threadId),
    respondToUserInput: (_, requestId, answers) => client.respondToUserInput?.(threadId, requestId, answers),
  });

  const rememberFreshThread = (threadId, runtimeClient, result) => {
    threadClients.set(threadId, runtimeClient);
    freshThreads.set(threadId, result);
    taskConfiguredClients.set(threadId, runtimeClient);
  };

  const registerHandoff = (employee, nativeId, runtimeClient, runtime) => {
    nativeThreads.set(nativeId, employee.id);
    rememberFreshThread(employee.mainThreadId, scopedClient(runtimeClient, nativeId), runtime);
  };

  const clientForThread = async (threadId, employee) => {
    const existing = threadClients.get(threadId);
    if (existing) return existing;
    const client = await clientForRoute(routeForEmployee(employee));
    const runtimeClient = nativeThreadId(employee) !== threadId ? scopedClient(client, nativeThreadId(employee)) : client;
    threadClients.set(threadId, runtimeClient);
    return runtimeClient;
  };

  const bindConversation = async (employee, threadId, creator) => {
    const current = conversationStore.findByAgentKind?.(employee.id, "direct");
    const bound = current?.runtimeKind === "codex" && current.runtimeSessionId === threadId;
    const binding = bound ? current : await conversationStore.bindRuntime({
      conversationId: employee.conversationId || "",
      agentId: employee.id,
      runtimeKind: "codex",
      runtimeSessionId: threadId,
      conversationKind: "direct",
    });
    if (!bound || employee.mainThreadId !== threadId) await registry.bindMainThread(employee.id, threadId, creator);
    if (binding.conversationId !== employee.conversationId) {
      await registry.bindConversation(employee.id, binding.conversationId);
    }
    return binding;
  };

  const resumeThread = async (threadId, employee) => {
    const runtimeClient = await clientForThread(threadId, employee);
    if (freshThreads.has(threadId)) return freshThreads.get(threadId);
    const config = taskService?.leaderConfig(employee.id);
    const hasTools = Object.keys(config || {}).length > 0;
    const needsReload = hasTools && taskConfiguredClients.get(threadId) !== runtimeClient;
    const ready = !needsReload || await unloadIdleThread(runtimeClient, threadId).catch(() => false);
    const result = await resumeConversationThread(runtimeClient, {
      threadId,
      excludeTurns: true,
      ...(hasTools ? { config,
        developerInstructions: conversationPrompt(employee.instructions),
      } : {}),
      ...executionPolicy,
    });
    if (ready) taskConfiguredClients.set(threadId, runtimeClient);
    return result;
  };

  const readAuthoritativeStatus = async (threadId, employee) => {
    try {
      const runtimeClient = await clientForThread(threadId, employee);
      // An idle native thread has no current turn to identify. Read history only
      // when metadata alone does not settle the question.
      const metadata = !statusFor(employee.id).turnId
        ? await runtimeClient.request("thread/read", { threadId, includeTurns: false }).catch(() => null)
        : null;
      const brief = metadata?.thread || metadata;
      const status = brief?.status || brief?.state;
      const flags = brief?.activeFlags;
      if ((status?.type || status) === "idle" && brief.active !== true && !Object.keys(flags || {}).length) {
        return { known: true, active: false, turnId: "" };
      }
      const result = await runtimeClient.request("thread/read", { threadId, includeTurns: true });
      const thread = result?.thread || result || {};
      const rawStatus = thread.status || thread.state;
      const running = state => ["active", "inProgress"].includes(state?.type || state);
      const turns = Array.isArray(thread.turns) ? thread.turns : [];
      const unfinished = turns.findLast(turn => running(turn?.status || turn?.state));
      const active = thread.active === true || running(rawStatus)
        // FEAT-002: an explicit idle status outranks a stale unfinished turn left in history (e.g. after a restart).
        || (!rawStatus && thread.active === undefined && Boolean(unfinished))
        || (Array.isArray(thread.activeFlags) && thread.activeFlags.length > 0)
        || (thread.activeFlags && typeof thread.activeFlags === "object" && Object.keys(thread.activeFlags).length > 0);
      return {
        known: Boolean(rawStatus || thread.active !== undefined || thread.activeFlags),
        active,
        turnId: clean(unfinished?.id || thread.turnId || rawStatus?.turnId, 160),
      };
    } catch {
      return { known: false, active: false, turnId: "" };
    }
  };

  const reconcileEmployeeIdle = async (employeeId) => {
    const status = statusFor(employeeId);
    const employee = registry.require(employeeId);
    if (!status.active || !employee.mainThreadId || sendLocks.has(employeeId)) return;
    const native = await readAuthoritativeStatus(employee.mainThreadId, employee);
    if (native.known && !native.active && statusFor(employeeId) === status) {
      publishStatus(employeeId, idleStatus());
    }
  };
  const startEmployeeThread = (client, employee, model, handoff) => {
    const config = taskService?.leaderConfig(employee.id);
    return startConversationThread(client, {
      cwd: clean(employee.projectRoot, 400) || projectRoot,
      developerInstructions: conversationPrompt(employee.instructions),
      config: handoff?.reasoningEffort ? { ...config, model_reasoning_effort: handoff.reasoningEffort } : config,
      ephemeral: false,
      serviceName: `negus-${employee.projectKey}`,
      ...(model ? { model } : {}),
      ...(handoff && { persistExtendedHistory: true }),
      ...executionPolicy,
    });
  };
  const startThread = async employee => {
    const route = routeForEmployee(employee);
    const runtimeClient = await clientForRoute(route);
    const result = await startEmployeeThread(runtimeClient, employee, route.model);
    const threadId = clean(result?.thread?.id, 120);
    if (!threadId) throw new Error("Codex 未返回员工主对话");
    threadEmployees.set(threadId, employee.id);
    rememberFreshThread(threadId, runtimeClient, result);
    try {
      await runtimeClient.request("thread/name/set", {
        threadId,
        name: `${employee.name} · 长期主对话`,
      });
    } catch {
      // Naming is helpful in Codex, but it is not the Negus identity binding.
    }
    return threadId;
  };

  const ensureOpen = async (employeeId, creator = { createdBy: "user" }) => {
    await modelChanges.get(employeeId);
    if (events.closed) throw new Error("员工运行时已关闭");
    const employee = registry.require(employeeId);
    const existing = openPromises.get(employee.id);
    // A concurrent opener may have resumed under a different request scope.
    if (existing) return { ...await existing, resumedHere: false };
    const opening = (async () => {
      let threadId = clean(employee.mainThreadId, 120);
      const hadExistingThread = Boolean(threadId);
      let resumedHere = false;
      if (threadId) {
        threadEmployees.set(threadId, employee.id);
        try {
          if (!employee.conversationArchived) {
            await resumeThread(threadId, employee);
            resumedHere = true;
          }
        } catch (error) {
          if (!/thread.*not found|not found.*thread|会话不存在/iu.test(String(error?.message || error))) throw error;
          threadId = "";
          await registry.bindMainThread(employee.id, "");
        }
      }
      if (!threadId) {
        threadId = await startThread(employee);
        resumedHere = true;
      }
      const latest = registry.require(employee.id);
      const binding = await bindConversation(latest, threadId, latest.mainThreadId === threadId ? latest.mainCreator : creator);
      if (!statusFor(employee.id).active) publishStatus(employee.id, idleStatus());
      if (hadExistingThread) {
        const beforeRead = statusFor(employee.id);
        const authoritative = await readAuthoritativeStatus(threadId, registry.require(employee.id));
        if (authoritative.known && authoritative.active && statusFor(employee.id) === beforeRead) {
          const turnId = authoritative.turnId || clean(statusFor(employee.id).turnId, 160);
          publishStatus(employee.id, turnId
            ? { phase: "working", label: "正在处理", detail: "", active: true, turnId }
            : {
              phase: "interrupted",
              label: "已中断",
              detail: "无法取得正在运行的任务编号，请重新发送",
              active: false,
              turnId: "",
            });
        }
      }
      return { employee: registry.require(employee.id), binding, threadId, resumedHere };
    })();
    openPromises.set(employee.id, opening);
    try {
      return await opening;
    } finally {
      if (openPromises.get(employee.id) === opening) openPromises.delete(employee.id);
    }
  };

  const getStatus = async (employeeId) => {
    const employee = registry.require(employeeId);
    return {
      employee: registry.get(employee.id),
      status: statusFor(employee.id),
      threadId: clean(employee.mainThreadId, 120) || null,
      conversationId: clean(employee.conversationId, 120) || null,
    };
  };

  const employeeForThread = threadId => {
    const id = threadEmployees.get(threadId);
    if (!id) throw statusError("员工 Thread 不存在", 404);
    return registry.require(id);
  };
  const clientForKnownThread = threadId => clientForThread(threadId, employeeForThread(threadId));
  const threadStatus = async id => {
    const threadId = clean(id, 120);
    const client = await clientForKnownThread(threadId);
    const request = client.probe || client.request;
    const result = await request.call(client, "thread/read", { threadId, includeTurns: false }, { timeoutMs: 5000, threadId });
    return result?.thread?.status || null;
  };
  const compactContext = async id => {
    const threadId = clean(id, 120);
    const employee = employeeForThread(threadId);
    const client = await clientForThread(threadId, employee);
    await resumeThread(threadId, employee);
    return client.request("thread/compact/start", { threadId });
  };

  const interrupt = async (employeeId, expectedTurnId = "") => {
    const employee = registry.require(employeeId);
    const current = statusFor(employee.id);
    const expected = clean(expectedTurnId, 160);
    if (expected && (!current.active || !current.turnId)) {
      throw statusError("Goal 对应任务已不在运行，请刷新后重试", 409);
    }
    if (expected && current.turnId !== expected) {
      throw statusError("员工当前任务不属于这个 Goal，已拒绝中断", 409);
    }
    if (!current.active || !current.turnId) return { employeeId: employee.id, status: "idle" };
    const { threadId } = await ensureOpen(employee.id);
    const runtimeClient = await clientForThread(threadId, employee);
    await interruptTurn(runtimeClient, threadId, current.turnId);
    publishStatus(employee.id, {
      phase: "interrupted",
      label: "已中断",
      detail: "Goal 已暂停或停止当前执行",
      active: false,
      turnId: current.turnId,
    });
    return { employeeId: employee.id, threadId, turnId: current.turnId, status: "interrupted" };
  };

  const goalRequest = async (threadId, method, patch = {}, options = {}) => {
    const employee = employeeForThread(threadId);
    const runtimeClient = await clientForThread(threadId, employee);
    const providerId = routeForEmployee(employee).modelProviderId;
    const attachmentRoot = providerId && providerId !== CURRENT_MODEL_PROVIDER_ID
      ? path.join(projectRoot, "runtime", "model-providers", providerId, "codex-home", "attachments")
      : path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "attachments");
    if (patch.objective !== undefined || patch.status === "active") await resumeThread(threadId, employee);
    return requestThreadGoal(runtimeClient, threadId, attachmentRoot, method, patch, options);
  };

  const pendingUserInput = async id => {
    const threadId = clean(id, 120);
    return (await clientForKnownThread(threadId)).getPendingUserInput?.(threadId) || null;
  };

  const respondToUserInput = async (id, requestId, answers) => {
    const threadId = clean(id, 120);
    return (await clientForKnownThread(threadId)).respondToUserInput?.(threadId, requestId, answers);
  };

  const sessions = employeeSessions({
    registry, latency, conversationStore, projectRoot, readHistory, readSavedHistory, readRevision, records,
    registerMedia, registerSession, statusFor, ensureOpen, clientForThread, freshThreads, threadEmployees,
  });
  const threads = {
    reconcileEmployeeIdle, clientForThread, resumeThread, clientForRoute,
    startEmployeeThread, registerHandoff, freshThreads,
  };
  const models = employeeModels({
    registry, modelProviders, conversationStore, execution, readSavedHistory, readRuntimeContext,
    statusFor, modelChanges, sendLocks, openPromises, threads, employeeForThread,
  });
  const sendMessage = employeeSender({
    registry, latency, modelProviders, projectRoot, topicRecords, growthService, events, models,
    modelChanges, sendLocks, ensureOpen, restoreArchivedThread: sessions.restoreArchivedThread,
    readAuthoritativeStatus, threads,
  });

  const close = () => {
    events.close();
    for (const submission of sendLocks.values()) clearEarlyEvents(submission);
    if (ownsDefaultClient) defaultClient.close();
  };

  return {
    hasPendingWork: () => openPromises.size > 0 || sendLocks.size > 0 || events.hasActiveTurns(),
    ...sessions,
    sendMessage,
    assertSendAvailable: models.assertSendAvailable,
    getModelSelection: models.getModelSelection,
    restoreFailedModel: models.restoreFailedModel,
    updateModelSettings: models.updateModelSettings,
    applyGoalSelection: async employeeId => {
      const pending = registry.require(employeeId).pendingModelSettings;
      if (pending) await models.applyPending(employeeId, pending);
    },
    getRuntimeContext: models.getRuntimeContext,
    acceptsProtocolMessage: events.acceptsProtocolMessage,
    publicProtocolMessage: events.publicProtocolMessage,
    publicThreadIdForNative: events.publicThreadIdForNative,
    getStatus,
    getThreadStatus: threadStatus,
    compactContext,
    interrupt,
    getGoal: (threadId, options) => goalRequest(threadId, "thread/goal/get", {}, options),
    setGoal: (threadId, patch, options) => goalRequest(threadId, "thread/goal/set", patch, options),
    clearGoal: (threadId) => goalRequest(threadId, "thread/goal/clear"),
    getPendingUserInput: pendingUserInput,
    respondToUserInput,
    supportsEmployee: (employeeId) => Boolean(registry.get(employeeId)),
    ownsConversation: (binding) => {
      const employee = registry.get(binding?.agentId);
      return Boolean(
        employee
          && clean(employee.conversationId, 120) === clean(binding?.conversationId, 120)
          && clean(employee.mainThreadId, 120) === clean(binding?.runtimeSessionId, 120),
      );
    },
    ownsThread: (threadId) => threadEmployees.has(clean(threadId, 120)) || nativeThreads.has(clean(threadId, 120)),
    isRuntimeThread: (threadId) => nativeThreads.has(clean(threadId, 120)),
    close,
  };
};
