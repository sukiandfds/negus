import { executionPolicy, turnExecutionPolicy } from "../execution/execution-policy.mjs";
import { startDirectTurn } from './conversation-provider-handoff.mjs';
import { topicWriter } from "../status-panel/topics.mjs";
import { startConversationThread, resumeConversationThread, steerTurn, interruptTurn } from "../execution/protocol.mjs";
import { latestAssistantReplyAtFromRollout } from "./rollout-summary.mjs";
import { nativePages } from "../execution/native-pages.mjs";
import path from "node:path";
import os from "node:os";
import { requestThreadGoal } from "../goals/thread-goal-objective.mjs";
import { createAppServerClient } from "../execution/app-server-client.mjs";
import { conversationPrompt, modelContext } from "./conversation-prompt.mjs";
import { readJsonFile } from "../persistence/json-file.mjs";
import { createNativeHistory } from "./native-history.mjs";
import { monitorNativeRuns } from "./native-run-monitor.mjs";
import { createNativeResume, isSameProjectRoot, threadNotLoaded, unloadIdleThread } from "./native-resume.mjs";
import { inputFromAttachments } from "./attachment-input.mjs";


export const createAppServerConversationStore = ({
  projectRoot, projectRoots = [projectRoot], registerMedia, onProtocolMessage, onSubmitted, onFailed, onHealthState,
  goalAttachmentRoot = path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "attachments"),
  autoTitleStateFile = "", onTopicChanged, topicRecords, publicThreadIdForNative = id => id,
  historyFallback,
  nativeSubagents,
  ordinaryRole = "",
  threadRuntimeOptions = async () => null,
  client = createAppServerClient(),
  supervision = {},
}) => {
  const topics = topicRecords || topicWriter(projectRoot, onTopicChanged);
  const isAllowedProjectRoot = (cwd) => {
    if (!cwd) return false;
    try {
      const resolved = path.resolve(cwd).toLowerCase();
      return projectRoots.some((root) => path.resolve(root).toLowerCase() === resolved);
    } catch { return false; }
  };
  const foreignThreadError = () => Object.assign(
    new Error("This conversation does not belong to the current project."),
    { statusCode: 403 },
  );
  // The app-server knows every thread on this computer. A thread id sent by a
  // browser may only be read or driven when it belongs to a registered project
  // or to a runtime this service manages (employees, agents).
  const assertAccessibleThread = async (thread) => {
    if (isAllowedProjectRoot(thread?.cwd) || await threadRuntimeOptions(thread)) return thread;
    throw foreignThreadError();
  };
  const threadCache = new Map();
  const freshThreadRuntime = new Map();
  const {
    listSessions, summarizeThreads, findSession, summaryFromThread,
    initialTopicTitleEligible, applyInitialTopicTitle,
  } = createNativeHistory({
    client, projectRoot, projectRoots, autoTitleStateFile, publicThreadIdForNative, registerMedia,
    assertAccessibleThread, threadCache, freshThreadRuntime, historyFallback,
  });
  const stopMonitoring = monitorNativeRuns({
    client, supervision, publicThreadIdForNative, onProtocolMessage, onHealthState, topics, applyInitialTopicTitle,
  });
  const listNativeSubagents = async (archived = false) => nativeSubagents?.(archived) || [];

  const withDeveloperInstructions = (
    { additionalDeveloperInstructions, developerInstructions, ...params } = {},
    { inherit = false, role = ordinaryRole } = {},
  ) => {
    if (inherit && developerInstructions == null && !additionalDeveloperInstructions) return params;
    return {
      ...params,
      developerInstructions: developerInstructions ? [developerInstructions, additionalDeveloperInstructions].filter(Boolean).join("\n")
        : conversationPrompt(role, additionalDeveloperInstructions),
    };
  };

  const fullAccess = async id => {
    const permissions = await readJsonFile(path.join(projectRoot, "runtime", "thread-permissions.json"), {});
    return !permissions[id] || permissions[id] === "full-access";
  };

  const createSession = async (model = "", requestedProjectRoot = "", options = {}) => {
    const cwd = requestedProjectRoot ? path.resolve(requestedProjectRoot) : projectRoot;
    if (!options.managed && !isAllowedProjectRoot(cwd)) throw new Error("This project folder is not registered in Negus.");
    const runtimeOptions = options.managed ? null : await threadRuntimeOptions({ id: "", cwd, fresh: true });
    const params = withDeveloperInstructions({
      cwd, sandbox: options.sandbox || executionPolicy.sandbox, approvalPolicy: options.approvalPolicy || executionPolicy.approvalPolicy,
      additionalDeveloperInstructions: options.additionalDeveloperInstructions ?? options.developerInstructions,
      ...runtimeOptions?.resume,
    }, { role: options.managed ? "" : ordinaryRole });
    if (model) params.model = model;
    if (options.handoffFrom) {
      if (!await fullAccess(options.handoffFrom)) delete params.sandbox;
      if (options.reasoningEffort) params.config = { ...params.config, model_reasoning_effort: options.reasoningEffort };
      params.persistExtendedHistory = true;
    }
    const result = await startConversationThread(client, params);
    let thread = result.thread;
    if (!thread?.id) throw new Error("Codex did not return the newly created Thread.");
    if (!thread.cwd) {
      const verified = await client.request("thread/read", { threadId: thread.id, includeTurns: false });
      thread = verified.thread || thread;
    }
    if (!isSameProjectRoot(thread.cwd, cwd)) {
      throw Object.assign(new Error("新对话未创建在所选项目中，请检查项目路径后重试。"), { statusCode: 502 });
    }
    // Native empty threads otherwise have no rollout to resume after a restart.
    if (options.persistEmptyThread) await client.request("thread/name/set", { threadId: thread.id, name: options.title || summaryFromThread(thread).title });
    runtimeOptions?.bindThread?.(thread.id);
    threadCache.set(thread.id, thread);
    if (!options.managed && !options.handoffFrom && !options.title) initialTopicTitleEligible.add(thread.id);
    freshThreadRuntime.set(thread.id, {
      ...result,
      model: result.model || model,
    });
    return summaryFromThread(thread);
  };

  const renameSession = async (threadId, name) => {
    initialTopicTitleEligible.delete(threadId);
    await ensureProjectThread(threadId);
    const result = await client.request("thread/name/set", { threadId, name });
    const cached = threadCache.get(threadId) || { id: threadId };
    const thread = result?.thread || { ...cached, name };
    threadCache.set(threadId, thread);
    return summaryFromThread(thread);
  };

  const listModels = async () => {
    const models = await nativePages(client, "model/list", { cursor: null }, { timeoutMs: null });
    return models.map((entry) => ({
      id: entry.id,
      model: entry.model,
      displayName: entry.displayName,
      description: entry.description,
      isDefault: entry.isDefault,
      supportedReasoningEfforts: entry.supportedReasoningEfforts || [],
    }));
  };

  const getThread = async (threadId) => threadCache.get(threadId)
    || (await client.request("thread/read", { threadId, includeTurns: false })).thread;

  const ensureProjectThread = async (threadId, publicThreadId = threadId) => {
    const thread = await getThread(threadId);
    const belongsToProject = isAllowedProjectRoot(thread?.cwd);
    let runtimeOptions = await threadRuntimeOptions(thread);
    const managed = Boolean(runtimeOptions && !runtimeOptions.ordinaryConversation);
    if (!belongsToProject && !runtimeOptions) throw foreignThreadError();
    if (belongsToProject && !runtimeOptions && await fullAccess(publicThreadId)) {
      runtimeOptions = { resume: { ...executionPolicy }, turn: { ...turnExecutionPolicy } };
    }
    threadCache.set(thread.id, thread);
    return { thread, runtimeOptions, managed };
  };

  const {
    loadThreadForResume, readSettingsThread, getSessionResumeInfo, releaseSession, resumeProviderSession,
  } = createNativeResume({
    client, ordinaryRole, threadCache, freshThreadRuntime, isAllowedProjectRoot,
    ensureProjectThread, summaryFromThread, historyFallback,
  });

  const resumeThread = async (threadId, publicThreadId = threadId) => {
    const { runtimeOptions } = await ensureProjectThread(threadId, publicThreadId).catch(async error => {
      if (!threadNotLoaded(error)) throw error;
      await loadThreadForResume(threadId);
      return ensureProjectThread(threadId, publicThreadId);
    });
    const freshRuntime = freshThreadRuntime.get(threadId);
    // New threads already start with their requested policy;
    // empty threads cannot be resumed before their first persisted turn.
    if (freshRuntime) return freshRuntime;
    if (runtimeOptions?.reloadToolsWhenIdle) await unloadIdleThread(client, threadId);
    return resumeConversationThread(client, withDeveloperInstructions({
      threadId,
      ...runtimeOptions?.resume,
    }));
  };

  const forkSession = async (threadId, lastTurnId) => {
    const { thread, runtimeOptions } = await ensureProjectThread(threadId);
    if (!lastTurnId) throw new Error("请选择一个已完成的对话位置再继续");
    const forkOptions = await threadRuntimeOptions({ id: "", cwd: thread.cwd || projectRoot, fresh: true });
    const result = await client.request("thread/fork", withDeveloperInstructions({
      threadId,
      lastTurnId,
      cwd: thread.cwd || projectRoot,
      ...(runtimeOptions?.resume || {}),
      ...(forkOptions?.resume || {}),
    }, { inherit: true }));
    if (!result?.thread) throw new Error("Codex 未返回新的分支会话");
    forkOptions?.bindThread?.(result.thread.id);
    threadCache.set(result.thread.id, result.thread);
    return summaryFromThread(result.thread, false);
  };

  const archiveSession = async (threadId) => {
    await ensureProjectThread(threadId);
    await client.request("thread/archive", { threadId });
    threadCache.delete(threadId);
    freshThreadRuntime.delete(threadId);
    return { threadId, archived: true };
  };

  const unarchiveSession = async (threadId) => {
    // Checked before unarchiving: a refused thread must not be changed.
    await assertAccessibleThread(await getThread(threadId));
    const result = await client.request("thread/unarchive", { threadId });
    if (!result?.thread) throw new Error("Codex 未返回恢复后的会话");
    threadCache.set(result.thread.id, result.thread);
    return summaryFromThread(result.thread, false);
  };

  const sendMessage = async (threadId, text, attachments = [], submissionId = "", settings = {}) => {
    const publicId = settings.publicThreadId || threadId;
    onSubmitted?.(publicId);
    try {
      const runtime = await resumeThread(threadId, publicId);
      const { runtimeOptions, managed } = await ensureProjectThread(threadId, publicId);
      const input = withDeveloperInstructions({
        threadId,
        input: await inputFromAttachments(text, attachments, { pluginActor: 'negus-assistant' }),
        ...(submissionId ? { clientUserMessageId: submissionId } : {}),
        ...(runtimeOptions?.turn || {}),
        additionalContext: { ...modelContext(settings.model || runtime?.model), ...runtimeOptions?.turn?.additionalContext },
        ...(settings.model ? { model: settings.model } : {}),
        ...(settings.reasoningEffort ? { effort: settings.reasoningEffort } : {}),
      });
      const result = await startDirectTurn(client, input, { topics: managed ? null : topics,
        publicThreadId: publicId, firstHandoff: settings.firstHandoff, assertExecution: settings.assertExecution });
      freshThreadRuntime.delete(threadId);
      const cached = threadCache.get(threadId);
      if (cached && !cached.preview) {
        cached.preview = text.trim() || attachments.map((item) => item.name).filter(Boolean).join("、");
      }
      return result;
    } catch (error) {
      onFailed?.(publicId, error);
      throw error;
    }
  };

  const steerMessage = async (threadId, turnId, text, attachments = [], submissionId = "", { assertExecution } = {}) => {
    await assertAccessibleThread(await getThread(threadId));
    const input = await inputFromAttachments(text, attachments, { pluginActor: 'negus-assistant' });
    assertExecution?.();
    return steerTurn(client, {
      threadId,
      input,
      ...(submissionId ? { clientUserMessageId: submissionId } : {}),
    }, turnId);
  };

  const interrupt = async (threadId, turnId) => {
    await assertAccessibleThread(await getThread(threadId));
    return interruptTurn(client, threadId, turnId);
  };

  const getRuntimeContext = async (threadId, options) => {
    // FEAT-001: reading settings must never acquire a writer.
    const thread = await readSettingsThread(threadId, options);
    const result = freshThreadRuntime.get(threadId) || {
      ...thread, ...await latestAssistantReplyAtFromRollout(thread.path, "latest"),
    };
    return {
      model: result.model || "",
      modelProvider: result.modelProvider || "",
      reasoningEffort: result.reasoningEffort || "",
      ...(result.usage ? { usage: result.usage } : {}),
    };
  };

  const getThreadStatus = async (threadId) => {
    const request = client.probe?.bind(client) || client.request.bind(client);
    const result = await request(
      "thread/read",
      { threadId, includeTurns: false },
      { timeoutMs: 5000, threadId },
    );
    if (result?.thread) await assertAccessibleThread(result.thread);
    return result.thread?.status || null;
  };

  const revertSession = async (threadId, beforeTurnId) => {
    await resumeThread(threadId);
    return client.request("thread/revert", { threadId, beforeTurnId });
  };

  const compactContext = async (threadId) => {
    await resumeThread(threadId);
    return client.request("thread/compact/start", { threadId });
  };

  const reviewSession = async (threadId) => {
    await ensureProjectThread(threadId);
    return client.request("review/start", { threadId });
  };

  const getGoal = async (threadId, options) => {
    const thread = await readSettingsThread(threadId, options);
    const historyHome = thread.path?.split(/[/\\](?:sessions|archived_sessions)[/\\]/)[0];
    const root = historyHome ? path.join(historyHome, 'attachments') : goalAttachmentRoot;
    return requestThreadGoal(client, threadId, root, "thread/goal/get", {}, options);
  };

  const setGoal = async (threadId, patch = {}, options) => {
    const activate = patch.objective !== undefined || patch.status === "active";
    if (activate) await resumeThread(threadId);
    else await ensureProjectThread(threadId);
    const result = await requestThreadGoal(client, threadId, goalAttachmentRoot, "thread/goal/set", patch, options);
    if (activate) freshThreadRuntime.delete(threadId);
    return result;
  };

  const clearGoal = async (threadId) => {
    await ensureProjectThread(threadId);
    return client.request("thread/goal/clear", { threadId });
  };

  const updateSettings = async (threadId, patch) => {
    const runtime = await resumeThread(threadId);
    const { model, reasoningEffort } = patch;
    await client.request("thread/settings/update", { threadId, ...(model !== undefined && { model }),
      ...(Object.hasOwn(patch, "reasoningEffort") && { effort: reasoningEffort }) });
    if (freshThreadRuntime.has(threadId)) freshThreadRuntime.set(threadId, { ...runtime, ...patch });
    return { model: runtime.model || "", modelProvider: runtime.modelProvider || "",
      reasoningEffort: runtime.reasoningEffort || "", ...patch };
  };
  const updateModel = (threadId, model, { reasoningEffort } = {}) =>
    updateSettings(threadId, { model, ...(reasoningEffort ? { reasoningEffort } : {}) });
  const updateReasoningEffort = (threadId, reasoningEffort) => updateSettings(threadId, { reasoningEffort });

  const getPendingUserInput = async (threadId) => client.getPendingUserInput?.(threadId) || null;

  const isFreshSession = (threadId) => freshThreadRuntime.has(threadId);

  const respondToUserInput = async (threadId, requestId, answers) => (
    client.respondToUserInput?.(threadId, requestId, answers)
  );

  const close = () => {
    stopMonitoring();
    client.close();
  };

  return {
    summarizeThreads, listSessions, listNativeSubagents, createSession, renameSession, applyInitialTopicTitle, findSession, sendMessage, steerMessage, interrupt,
    forkSession, archiveSession, unarchiveSession,
    listModels, updateModel, updateReasoningEffort, getRuntimeContext, getThreadStatus,
    revertSession, compactContext, reviewSession, getGoal, setGoal, clearGoal,
    getPendingUserInput, respondToUserInput, isFreshSession, close,
    getSessionResumeInfo, releaseSession, resumeProviderSession,
  };
};
