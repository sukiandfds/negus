import { readStateFile, isRecord, writeJsonFileAtomic } from "../persistence/json-file.mjs";
import { compactionTrace, scheduleCompactionRead } from '../ops-latency/compaction.mjs';
import { modelFailure } from "../models/model-execution-records.mjs";
import { verifiedContextWindow } from '../models/model-catalog.mjs';

function compactionFailure(error) {
  const failure = modelFailure(error);
  return failure.code === "execution_failed" ? "上下文压缩失败" : failure.reason;
}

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
  stateFile, latency, broadcast, getExecutionStatus, knownFinishedTurn, getRuntimeContext, compactContext, onCompacted = () => {}, onError = () => {},
}) => {
  const states = new Map();
  const compactions = new Map();
  let closed = false;
  // Standalone employee compactions may never enter the execution tracker.
  const finished = new Map();
  const rememberCompaction = (threadId, operation) => {
    if (!operation?.turnId) return;
    const turns = finished.get(threadId) || new Map();
    finished.set(threadId, turns);
    // One user turn may contain multiple distinct native compaction items.
    if (operation.native && operation.itemId) {
      const items = turns.get(operation.turnId) || new Set();
      items.add(operation.itemId);
      turns.set(operation.turnId, items);
    } else turns.set(operation.turnId, null);
  };
  const noticeTimers = new Map();
  const validThreshold = value => Number.isInteger(value) && value >= MIN_THRESHOLD && value <= MAX_THRESHOLD;
  let settings = await readStateFile(stateFile, { version: 1, defaultThreshold: DEFAULT_THRESHOLD, threads: {} },
    state => validThreshold(state.defaultThreshold) && isRecord(state.threads)
      && Object.values(state.threads).every(value => value === null || validThreshold(value)));
  let writeChain = Promise.resolve();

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
    if (patch.phase && (patch.phase !== current.phase || patch.compactionUpdatedAt)) {
      next.compactionUpdatedAt = patch.phase === "compacting" ? patch.compactionUpdatedAt ?? null : null;
      next.inTurn = patch.phase === "compacting" && Boolean(compactions.get(threadId)?.native);
      next.compactionRevision = current.compactionRevision + 1;
    }
    states.set(threadId, next);
    if (current.phase === "compacting" && ["completed", "failed"].includes(patch.phase)) {
      const operation = compactions.get(threadId);
      operation?.cancelRead?.();
      rememberCompaction(threadId, operation);
      compactions.delete(threadId);
      operation?.trace?.finish(patch.phase);
      onCompacted(threadId, patch.phase, operation);
      if (patch.phase === "completed") {
        const timer = setTimeout(() => {
          noticeTimers.delete(threadId);
          if (statusFor(threadId).compactionRevision === next.compactionRevision) clearNotice(threadId);
        }, 2500);
        timer.unref?.();
        noticeTimers.set(threadId, timer);
      }
    }
    broadcast(publicStatus(next));
    return next;
  };

  const clearNotice = threadId => {
    clearTimeout(noticeTimers.get(threadId));
    noticeTimers.delete(threadId);
    if (["completed", "failed"].includes(states.get(threadId)?.phase)) {
      publish(threadId, { phase: "idle", message: "" });
    }
  };

  const startCompaction = async (threadId, source, trace) => {
    const current = statusFor(threadId);
    if (current.phase === "compacting") return publicStatus(current);
    const previous = getExecutionStatus(threadId);
    const operation = { previous, turnId: null, trace };
    trace?.mark('starting');
    compactions.set(threadId, operation);
    clearTimeout(noticeTimers.get(threadId));
    noticeTimers.delete(threadId);
    const started = publish(threadId, {
      phase: "compacting",
      message: source === "auto" ? "已到阈值，正在自动压缩" : "正在压缩上下文",
      compactionSource: source,
    });
    try {
      const result = await compactContext(threadId);
      trace?.mark('accepted');
      operation.turnId ||= result?.turnId || result?.turn?.id;
      return publicStatus(statusFor(threadId));
    } catch (error) {
      trace?.mark('rejected');
      const isCurrent = compactions.get(threadId) === operation;
      onError(threadId, error, { current: isCurrent, compactionRevision: started.compactionRevision });
      const message = compactionFailure(error);
      if (isCurrent) publish(threadId, { phase: "failed", message });
      throw Object.assign(Error(message), { statusCode: error?.statusCode });
    }
  };

  const requestCompaction = async (threadId, source = "manual") => {
    const trace = compactionTrace(latency,threadId,source);
    if (!statusFor(threadId).model) {
      let runtime;
      try { runtime = await getRuntimeContext(threadId); }
      catch (error) { trace?.mark('prepare_failed'); throw error; }
      publish(threadId, {
        model: runtime.model || "",
        reasoningEffort: runtime.reasoningEffort || "",
      });
    }
    const current = statusFor(threadId);
    if (current.phase === "compacting" || current.phase === "queued") {
      trace?.mark('already_pending');
      return publicStatus(current);
    }
    const execution = getExecutionStatus(threadId);
    if (execution.active) {
      trace?.mark('waiting');
      compactions.set(threadId, { waitingFor: execution.turnId, trace });
      return publicStatus(publish(threadId, {
        phase: "queued",
        message: source === "auto" ? "已到阈值，任务完成后自动压缩" : "当前任务完成后压缩",
        compactionSource: source,
      }));
    }
    return startCompaction(threadId, source, trace);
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
    if (threshold !== null && !validThreshold(threshold)) {
      const error = new Error(`Auto compact threshold must be null or an integer from ${MIN_THRESHOLD} to ${MAX_THRESHOLD}.`);
      error.statusCode = 400;
      throw error;
    }
    const write = writeChain.then(async () => {
      const next = { ...settings, threads: { ...settings.threads, [threadId]: threshold } };
      await writeJsonFileAtomic(stateFile, next);
      settings = next;
    });
    writeChain = write.catch(() => {});
    await write;
    publish(threadId, { autoCompactThreshold: threshold });
    maybeAutoCompact(threadId);
    return publicStatus(statusFor(threadId));
  };

  const handleProtocolMessage = (message) => {
    const { method, params = {} } = message || {};
    const threadId = params.threadId;
    if (!threadId) return;

    const operation = compactions.get(threadId);
    const turnId = params.turnId || params.turn?.id || params.item?.turnId;
    const compactionItem = params.item?.type === "contextCompaction";
    const phase = states.get(threadId)?.phase;
    const past = turnId ? finished.get(threadId)?.get(turnId) : undefined;
    const stale = past === null || past?.has(params.item?.id);
    if (stale && (compactionItem || method === "thread/compacted" ||
        method === "turn/started" || method === "turn/completed" || method === "error")) return;
    if (method === "item/started" && compactionItem) {
      if (turnId && knownFinishedTurn?.(threadId, turnId)) return;
      const execution = getExecutionStatus(threadId);
      if (execution.active && execution.turnId && turnId && execution.turnId !== turnId) return;
      if (phase === "compacting") {
        if ((operation.turnId && operation.turnId !== turnId) || operation.itemId) return;
        operation.turnId ||= turnId;
        operation.itemId = params.item.id;
        publish(threadId, { phase, compactionUpdatedAt: now() });
      } else {
        // Native compression in the running turn also satisfies a pending request.
        if (operation?.waitingFor && operation.waitingFor !== turnId) return;
        compactions.set(threadId, { turnId, itemId: params.item.id, native: true,
          trace: operation?.trace ?? compactionTrace(latency,threadId,'native') });
        publish(threadId, { phase: "compacting", compactionUpdatedAt: now(),
          message: "正在自动压缩上下文", compactionSource: "auto" });
      }
      const current = compactions.get(threadId);
      current.trace?.observe(method,params,turnId);
      if (!closed && current.turnId && !current.cancelRead &&
          !(execution.turnId === current.turnId && execution.interruptionReason === 'userStop')) {
        current.cancelRead = scheduleCompactionRead(params.item, current.turnId, current.trace);
      }
      return;
    }
    if (phase === "queued") {
      if (method === "turn/started" && !operation.waitingFor) operation.waitingFor = turnId;
      if (method === "turn/completed" && (operation.waitingFor ? turnId === operation.waitingFor
          : !getExecutionStatus(threadId).active)) {
        void startCompaction(threadId, statusFor(threadId).compactionSource, operation.trace).catch(() => {});
        return;
      }
    }
    if (phase === "compacting") {
      const compacted = method === "thread/compacted" || (method === "item/completed" && compactionItem);
      const terminal = method === "turn/completed" || (method === "error" && !params.willRetry);
      if (!compacted && !terminal && turnId && turnId === operation.turnId)
        operation.trace?.observe(method,params,turnId);
      if (compacted || terminal) {
        if (turnId && operation.turnId && turnId !== operation.turnId) return;
        if (compactionItem && operation.itemId && operation.itemId !== params.item.id) return;
        const execution = getExecutionStatus(threadId);
        const identified = compactionItem || params.turn?.items?.some(item => item.type === "contextCompaction");
        if (!operation.turnId && (identified || method === "thread/compacted")) {
          if (turnId && operation.previous?.turnId === turnId) return;
          operation.turnId = turnId;
        }
        if (!operation.turnId && (turnId || execution.active)) return;
        if (!turnId && !compacted && execution.active) return;
        operation.trace?.observe(method,params,turnId);
        // Standalone compaction has its own native terminal event on both routes.
        if (compacted && !operation.native && operation.turnId) return;
        const completed = compacted || params.turn?.status === "completed";
        const message = completed ? "上下文压缩完成" : params.turn?.status === "interrupted"
          ? "上下文压缩已中断" : compactionFailure(params.error || params.turn?.error);
        publish(threadId, { phase: completed ? "completed" : "failed", message });
        broadcast({ type: "sessions_changed", threadId });
        return;
      }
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
    if (method === "thread/settings/updated" || method === "model/rerouted") {
      const model = params.threadSettings?.model || params.toModel || statusFor(threadId).model;
      const modelChanged = Boolean(model && statusFor(threadId).model && model !== statusFor(threadId).model);
      publish(threadId, {
        model,
        reasoningEffort: params.threadSettings?.effort || statusFor(threadId).reasoningEffort,
        ...(modelChanged ? { usedTokens: null, contextWindow: null, percentage: null } : {}),
      });
      return;
    }
    if (!operation && (method === "thread/compacted" || (method === "item/completed" && compactionItem))) {
      broadcast({ type: "sessions_changed", threadId });
    }
  };

  return {
    traceFor: threadId => compactions.get(threadId)?.trace,
    getStatus: (threadId) => publicStatus(statusFor(threadId)),
    load,
    setThreshold,
    requestCompaction,
    handleProtocolMessage,
    clearNotice,
    cancelRead(threadId, turnId) {
      const operation = compactions.get(threadId);
      if (operation?.turnId === turnId) operation?.cancelRead?.();
    },
    close: () => {
      closed = true;
      for (const operation of compactions.values()) operation.cancelRead?.();
      for (const timer of noticeTimers.values()) clearTimeout(timer);
      return writeChain;
    },
  };
};
