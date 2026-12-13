import { readJsonFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";
import { verifiedContextWindow } from '../models/model-catalog.mjs';

const DEFAULT_THRESHOLD = 80;
const MIN_THRESHOLD = 50;
const MAX_THRESHOLD = 95;

const now = () => new Date().toISOString();

const emptyStatus = (threadId, threshold) => ({
  type: "context_status",
  threadId,
  model: "",
  reasoningEffort: "",
  usedTokens: null,
  contextWindow: null,
  percentage: null,
  autoCompactThreshold: threshold,
  phase: "idle",
  message: "",
  updatedAt: null,
  compactionRevision: 0,
});

export const createContextManagementService = async ({
  stateFile, broadcast, getExecutionStatus, getRuntimeContext, compactContext, onCompacted = () => {}, onError = () => {},
}) => {
  const states = new Map();
  let settings = { version: 1, defaultThreshold: DEFAULT_THRESHOLD, threads: {} };
  let writeChain = Promise.resolve();

  try {
    const stored = await readJsonFile(stateFile, {});
    settings = {
      version: 1,
      defaultThreshold: Number.isInteger(stored.defaultThreshold) ? stored.defaultThreshold : DEFAULT_THRESHOLD,
      threads: stored.threads && typeof stored.threads === "object" ? stored.threads : {},
    };
  } catch {}

  const thresholdFor = (threadId) => Object.prototype.hasOwnProperty.call(settings.threads, threadId)
    ? settings.threads[threadId]
    : settings.defaultThreshold;

  const statusFor = (threadId) => {
    if (!states.has(threadId)) states.set(threadId, emptyStatus(threadId, thresholdFor(threadId)));
    return states.get(threadId);
  };

  const publicStatus = (status) => {
    const { compactionSource, lastAutoTriggerTokens, ...value } = status;
    return value;
  };

  const publish = (threadId, patch = {}) => {
    const current = statusFor(threadId);
    const next = { ...current, ...patch, updatedAt: now() };
    if (patch.phase && patch.phase !== current.phase) {
      next.compactionUpdatedAt = next.updatedAt;
      next.compactionRevision = current.compactionRevision + 1;
    }
    states.set(threadId, next);
    broadcast(publicStatus(next));
    if (current.phase === "compacting" && patch.phase === "completed") onCompacted(threadId);
    return next;
  };

  const persistSettings = () => {
    writeChain = writeChain.then(async () => {
      await writeJsonFileAtomic(stateFile, settings);
    });
    return writeChain;
  };

  const startCompaction = async (threadId, source) => {
    const current = statusFor(threadId);
    if (current.phase === "compacting") return publicStatus(current);
    const started = publish(threadId, {
      phase: "compacting",
      message: source === "auto" ? "已到阈值，正在自动压缩" : "正在压缩上下文",
      compactionSource: source,
    });
    try {
      await compactContext(threadId);
      return publicStatus(statusFor(threadId));
    } catch (error) {
      const latest = statusFor(threadId);
      const isCurrent = latest.phase === "compacting" && latest.compactionRevision === started.compactionRevision;
      onError(threadId, error, { current: isCurrent, compactionRevision: started.compactionRevision });
      if (isCurrent) publish(threadId, {
        phase: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };

  const requestCompaction = async (threadId, source = "manual") => {
    if (!statusFor(threadId).model) {
      const runtime = await getRuntimeContext(threadId);
      publish(threadId, {
        model: runtime.model || "",
        reasoningEffort: runtime.reasoningEffort || "",
      });
    }
    const current = statusFor(threadId);
    if (current.phase === "compacting" || current.phase === "queued") return publicStatus(current);
    if (getExecutionStatus(threadId).active) {
      return publicStatus(publish(threadId, {
        phase: "queued",
        message: source === "auto" ? "已到阈值，任务完成后自动压缩" : "当前任务完成后压缩",
        compactionSource: source,
      }));
    }
    return startCompaction(threadId, source);
  };

  const maybeAutoCompact = (threadId) => {
    const current = statusFor(threadId);
    const threshold = current.autoCompactThreshold;
    const reachedThreshold = threshold !== null
      && Number.isFinite(current.usedTokens)
      && Number.isFinite(current.contextWindow)
      && current.contextWindow > 0
      && current.usedTokens >= (current.contextWindow * threshold) / 100;
    if (!reachedThreshold) {
      if (current.lastAutoTriggerTokens !== null) states.set(threadId, { ...current, lastAutoTriggerTokens: null });
      return;
    }
    if (["queued", "compacting"].includes(current.phase)) return;
    if (current.lastAutoTriggerTokens === current.usedTokens) return;
    states.set(threadId, { ...current, lastAutoTriggerTokens: current.usedTokens });
    void requestCompaction(threadId, "auto").catch(() => {});
  };

  const load = async (threadId) => {
    const before = statusFor(threadId);
    const runtime = await getRuntimeContext(threadId);
    // A read must not publish its own next invalidation or overwrite a newer runtime event.
    if (statusFor(threadId) !== before) {
      const current = statusFor(threadId);
      states.set(threadId, { ...current,
        model: current.model || runtime.model || '',
        reasoningEffort: current.reasoningEffort || runtime.reasoningEffort || '',
        ...(current.lastSuccessfulSettings === undefined && runtime.lastSuccessfulSettings !== undefined
          ? { lastSuccessfulSettings: runtime.lastSuccessfulSettings } : {}),
      });
      return publicStatus(statusFor(threadId));
    }
    const model = runtime.model || statusFor(threadId).model;
    const modelChanged = Boolean(model && statusFor(threadId).model && model !== statusFor(threadId).model);
    const verifiedWindow = verifiedContextWindow(model);
    states.set(threadId, { ...before,
      updatedAt: before.updatedAt || now(),
      model,
      reasoningEffort: runtime.reasoningEffort || statusFor(threadId).reasoningEffort,
      ...(runtime.lastSuccessfulSettings !== undefined ? { lastSuccessfulSettings: runtime.lastSuccessfulSettings } : {}),
      ...(modelChanged ? { usedTokens: null, contextWindow: null, percentage: null } : {}),
      ...(runtime.usage && statusFor(threadId) === before ? {
        ...runtime.usage,
        percentage: Math.min(100, Math.round(runtime.usage.usedTokens / runtime.usage.contextWindow * 100)),
      } : {}),
      ...(verifiedWindow ? { contextWindow: verifiedWindow,
        percentage: Number.isFinite(runtime.usage?.usedTokens ?? before.usedTokens)
          ? Math.min(100, Math.round((runtime.usage?.usedTokens ?? before.usedTokens) / verifiedWindow * 100)) : null } : {}),
    });
    return publicStatus(statusFor(threadId));
  };

  const setThreshold = async (threadId, threshold) => {
    if (threshold !== null && (!Number.isInteger(threshold) || threshold < MIN_THRESHOLD || threshold > MAX_THRESHOLD)) {
      const error = new Error(`Auto compact threshold must be null or an integer from ${MIN_THRESHOLD} to ${MAX_THRESHOLD}.`);
      error.statusCode = 400;
      throw error;
    }
    settings = { ...settings, threads: { ...settings.threads, [threadId]: threshold } };
    await persistSettings();
    publish(threadId, { autoCompactThreshold: threshold });
    maybeAutoCompact(threadId);
    return publicStatus(statusFor(threadId));
  };

  const handleProtocolMessage = (message) => {
    const { method, params = {} } = message || {};
    const threadId = params.threadId;
    if (!threadId) return;

    if (method === "turn/completed" && statusFor(threadId).phase === "compacting"
      && ["completed", "interrupted"].includes(params.turn?.status)) {
      const completed = params.turn.status === "completed";
      publish(threadId, { phase: completed ? "completed" : "failed", message: completed ? "上下文压缩完成" : "上下文压缩已中断" });
      broadcast({ type: "sessions_changed", threadId });
      return;
    }

    if (statusFor(threadId).phase === "compacting"
      && ((method === "error" && !params.willRetry) || (method === "turn/completed" && params.turn?.status === "failed"))) {
      publish(threadId, { phase: "failed", message: params.error?.message || params.turn?.error?.message || "上下文压缩失败" });
      return;
    }

    if (method === "thread/tokenUsage/updated") {
      const usedTokens = Number(params.tokenUsage?.last?.totalTokens);
      const contextWindow = verifiedContextWindow(statusFor(threadId).model) || Number(params.tokenUsage?.modelContextWindow);
      const validUsage = Number.isFinite(usedTokens) && usedTokens >= 0;
      const validWindow = Number.isFinite(contextWindow) && contextWindow > 0;
      publish(threadId, {
        usedTokens: validUsage ? usedTokens : null,
        contextWindow: validWindow ? contextWindow : null,
        percentage: validUsage && validWindow ? Math.min(100, Math.round((usedTokens / contextWindow) * 100)) : null,
      });
      maybeAutoCompact(threadId);
      return;
    }
    if (method === "thread/settings/updated") {
      const model = params.threadSettings?.model || statusFor(threadId).model;
      const modelChanged = Boolean(model && statusFor(threadId).model && model !== statusFor(threadId).model);
      publish(threadId, {
        model,
        reasoningEffort: params.threadSettings?.effort || statusFor(threadId).reasoningEffort,
        ...(modelChanged ? { usedTokens: null, contextWindow: null, percentage: null } : {}),
      });
      return;
    }
    if (method === "model/rerouted") {
      const model = params.toModel || statusFor(threadId).model;
      const modelChanged = Boolean(model && statusFor(threadId).model && model !== statusFor(threadId).model);
      publish(threadId, {
        model,
        ...(modelChanged ? { usedTokens: null, contextWindow: null, percentage: null } : {}),
      });
      return;
    }
    if (method === "thread/compacted" || (method === "item/completed" && params.item?.type === "contextCompaction")) {
      publish(threadId, { phase: "completed", message: "上下文压缩完成" });
      broadcast({ type: "sessions_changed", threadId });
      return;
    }
    if (method === "turn/completed" && statusFor(threadId).phase === "queued") {
      const source = statusFor(threadId).compactionSource || "manual";
      void startCompaction(threadId, source).catch(() => {});
    }
  };

  return {
    getStatus: (threadId) => publicStatus(statusFor(threadId)),
    load,
    setThreshold,
    requestCompaction,
    handleProtocolMessage,
    close: () => writeChain,
  };
};
