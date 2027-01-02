import { inputQuestions } from './input-questions.mjs';
import { createExecutionState, completedNotices, itemKey } from "./state.mjs";
import { codexMessageId, isRestartContinuation, protocolUserSubmission } from "../conversations/message-identity.mjs";
import { noticeAuthor } from "./progress-notice.mjs";
import { acceptedInputEvent, publishSubmitted } from "../conversations/conversation-input.mjs";
import { threadPhase, turnCompletion, waitingPhaseFor } from "./protocol.mjs";
import { activityFromItem, detailFromItem, stateFromItem, terminalPhases } from "./activity.mjs";
import { messageFromThreadItem } from "../conversations/content-blocks.mjs";
import { isMediaToolCall } from "../media/content-media.mjs";

const phaseLabels = { idle: "Codex 已就绪", working: "Codex 正在处理任务", systemError: "Codex 连接异常",
  waitingOnApproval: "需要在电脑端确认", waitingOnUserInput: "Codex 正在等待补充信息" };

export const createExecutionTracker = ({ broadcast, onUserStop, stateFile = "", onTurnTerminal = () => {}, registerMedia = () => null, observeLatency }) => {
  const {
    statuses, completedMessages, history, historyChanged, messageTimes, eventEpoch, schedulePersist, persistNow, close,
    checkpointRestart, restartPending, resumeRestart,
  } = createExecutionState(stateFile);
  const activeGoals = new Set();
  const inferredFinal = new Map();
  const itemTurns = new Map();
  const retiredTurns = new Map();
  const completedTurns = new Map();
  const reasoningBuffers = new Map();
  const isConversationItem = (item) => ["userMessage", "agentMessage", "imageGeneration"].includes(item?.type)
    || isMediaToolCall(item);
  const protocolEventTimes = new Map();
  const eventSequences = new Map();
  const maxRetiredTurns = 20;
  const maxItemTurns = 500;

  const rememberTurn = (index, threadId, turnId) => {
    if (!threadId || !turnId) return;
    const turns = index.get(threadId) || new Set();
    turns.add(turnId);
    if (turns.size > maxRetiredTurns) turns.delete(turns.values().next().value);
    index.set(threadId, turns);
  };

  const rememberItemTurn = (threadId, itemId, turnId) => {
    if (!threadId || !itemId || !turnId) return;
    itemTurns.set(itemKey(threadId, itemId), turnId);
    while (itemTurns.size > maxItemTurns) itemTurns.delete(itemTurns.keys().next().value);
  };

  const turnIdFor = (threadId, params = {}, itemId = "") => (
    String(params.turnId || params.turn?.id || (itemId ? itemTurns.get(itemKey(threadId, itemId)) : "") || statuses.get(threadId)?.turnId || "")
  );

  const isRetiredTurn = (threadId, turnId) => {
    if (!turnId) return false;
    const currentTurnId = statuses.get(threadId)?.turnId || "";
    return retiredTurns.get(threadId)?.has(turnId) === true
      || Boolean(currentTurnId && currentTurnId !== turnId);
  };

  const nextEventMetadata = (threadId) => {
    const eventSeq = (eventSequences.get(threadId) || 0) + 1;
    eventSequences.set(threadId, eventSeq);
    return { eventEpoch, eventSeq };
  };

  const broadcastThreadEvent = (threadId, value) => {
    if (value.type === "user_message_submitted" && isRestartContinuation(value.submissionId)) return;
    if (value.type === "user_message_accepted" && isRestartContinuation(value.submissionId)) {
      rememberItemTurn(threadId, "submission:" + value.submissionId, value.turnId);
      return;
    }
    if (value.type === "user_message_submitted" && value.submissionId && value.createdAt) {
      const key = itemKey(threadId, `submission:${value.submissionId}`);
      if (!messageTimes.has(key)) messageTimes.set(key, value.createdAt);
      schedulePersist();
    }
    if (value.type === "user_message_accepted" && value.submissionId) {
      rememberItemTurn(threadId, "submission:" + value.submissionId, value.turnId);
    }
    broadcast({ ...value, ...nextEventMetadata(threadId) });
  };

  const publish = (threadId, next) => {
    if (!threadId) return;
    const previous = statuses.get(threadId);
    const active = next.active ?? (!terminalPhases.has(next.phase) && next.phase !== "idle");
    const now = new Date().toISOString();
    const incomingTurnId = next.turnId || "";
    const turnChanged = Boolean(previous?.turnId && incomingTurnId && previous.turnId !== incomingTurnId);
    const beginsTurn = next.phase === "submitted" || (active && !previous?.active) || turnChanged;
    const sameStoppedTurn = next.phase !== "submitted" && incomingTurnId
      && previous?.turnId === incomingTurnId && previous.interruptionReason === "userStop";
    if (beginsTurn && previous?.turnId && previous.turnId !== incomingTurnId) {
      rememberTurn(retiredTurns, threadId, previous.turnId);
    }
    if (beginsTurn || !active) inferredFinal.delete(threadId);
    let activities = beginsTurn ? [] : previous?.activities || [];
    if (next.activity) {
      const index = activities.findIndex((activity) => activity.id === next.activity.id);
      activities = index >= 0
        ? activities.map((activity, activityIndex) => activityIndex === index ? next.activity : activity)
        : [...activities, next.activity];
    }
    const status = {
      type: "execution_status",
      threadId,
      turnId: beginsTurn ? next.turnId || "" : next.turnId ?? previous?.turnId ?? "",
      phase: next.phase,
      label: next.label,
      detail: next.detail || "",
      interruptionReason: !beginsTurn || sameStoppedTurn ? previous?.interruptionReason : undefined,
      notices: next.notices ?? (beginsTurn ? [] : previous?.notices || []),
      retryNotices: next.retryNotices ?? (beginsTurn ? [] : previous?.retryNotices || []),
      commentary: beginsTurn ? "" : previous?.commentary || "",
      hasFinalAnswer: beginsTurn ? undefined : next.hasFinalAnswer ?? previous?.hasFinalAnswer,
      streamingItemId: beginsTurn || !active ? "" : previous?.streamingItemId || "",
      streamingText: beginsTurn || !active ? "" : previous?.streamingText || "",
      activities,
      active,
      startedAt: active ? beginsTurn ? now : previous?.startedAt || now : previous?.startedAt || null,
      updatedAt: now,
      durationMs: beginsTurn ? next.durationMs ?? null : next.durationMs ?? previous?.durationMs ?? null,
      lastEventAt: protocolEventTimes.get(threadId) || previous?.lastEventAt || null,
      lastProbeAt: next.lastProbeAt ?? previous?.lastProbeAt ?? null,
      ...nextEventMetadata(threadId),
    };
    if (status.phase === "completed") {
      status.notices = completedNotices(status);
      status.retryNotices = [];
    }
    statuses.set(threadId, status);
    questions.transition(threadId, status);
    schedulePersist();
    broadcast(status);
  };

  const markSubmitted = (threadId) => publish(threadId, {
    phase: "submitted",
    label: "指令已发送，正在连接 Codex",
  });

  const recordUserStop = async (threadId, turnId) => {
    const current = statuses.get(threadId);
    if (!turnId || current?.turnId !== turnId) return;
    statuses.delete(threadId);
    statuses.set(threadId, { ...current, interruptionReason: "userStop" });
    onUserStop?.(threadId, turnId);
    questions.transition(threadId, statuses.get(threadId));
    if (stateFile) await persistNow();
  };

  const markFailed = (threadId, error) => {
    const current = statuses.get(threadId);
    if (current?.turnId && current.phase !== "submitted") return;
    publish(threadId, {
      phase: "failed",
      label: "Codex 启动任务失败",
      detail: error instanceof Error ? error.message : String(error),
    });
  };

  const completeActivity = (threadId, item) => {
    const previous = statuses.get(threadId);
    if (!previous) return;
    const existingReasoning = item?.type === "reasoning"
      ? previous.activities.find((value) => value.id === "reasoning-current")
      : null;
    const activity = existingReasoning?.detail
      ? { ...existingReasoning, label: "分析完成", completed: true, updatedAt: new Date().toISOString() }
      : activityFromItem(item, true);
    if (!activity) return;
    const index = previous.activities.findIndex((value) => value.id === activity.id);
    const activities = index >= 0
      ? previous.activities.map((value, activityIndex) => activityIndex === index ? activity : value)
      : [...previous.activities, activity];
    const status = { ...previous, activities, updatedAt: activity.updatedAt, ...nextEventMetadata(threadId) };
    statuses.set(threadId, status);
    schedulePersist();
    broadcast(status);
  };

  const updateCommentary = (threadId, text) => {
    const previous = statuses.get(threadId);
    if (!previous) return;
    const now = new Date().toISOString();
    const status = { ...previous, commentary: text, updatedAt: now, ...nextEventMetadata(threadId) };
    statuses.set(threadId, status);
    schedulePersist();
    broadcast(status);
  };

  const addReasoningSummary = (threadId, itemId, delta) => {
    const addition = String(delta || "");
    if (!addition || !threadId) return;
    const previousBuffer = reasoningBuffers.get(threadId);
    const text = `${previousBuffer?.itemId === itemId ? previousBuffer.text : ""}${addition}`
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, 600);
    reasoningBuffers.set(threadId, { itemId, text });
    if (!text) return;
    publish(threadId, {
      phase: "working",
      label: "Codex 正在分析任务",
      detail: text,
      activity: {
        id: "reasoning-current",
        phase: "working",
        label: "正在分析任务",
        detail: text,
        completed: false,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const knownFinishedTurn = (threadId, turnId) =>
    retiredTurns.get(threadId)?.has(turnId) || completedTurns.get(threadId)?.has(turnId);

  const questions = inputQuestions({broadcast:broadcastThreadEvent, status:id=>statuses.get(id), publish, observeLatency});
  const handleProtocolMessage = (message) => {
    const { method, params = {} } = message || {};
    const threadId = params.threadId;
    if (!threadId) return;
    if (method === "thread/goal/updated") {
      history.rememberGoal(threadId, params.goal, params.turnId);
      if (params.goal?.status === "active") activeGoals.add(threadId);
      else activeGoals.delete(threadId);
    }
    if (method === "thread/goal/cleared") activeGoals.delete(threadId);

    if (method === "turn/started") {
      const turnId = String(params.turn?.id || "");
      const current = statuses.get(threadId);
      if (!turnId && current?.active && current.turnId && current.phase !== "submitted") return;
      if (turnId && knownFinishedTurn(threadId, turnId)) return;
      observeLatency?.(method, activeGoals.has(threadId) && current?.phase !== "submitted"
        ? { ...params, latencyAutomatic:true } : params, threadId, turnId, message.latencyAt);
      protocolEventTimes.set(threadId, new Date().toISOString());
      reasoningBuffers.delete(threadId);
      publish(threadId, { phase: "working", label: "Codex 正在处理任务", turnId: params.turn?.id || "" });
      broadcastThreadEvent(threadId, { type: "sessions_changed", threadId });
      return;
    }
    if (method === "turn/completed") {
      const turnId = String(params.turn?.id || "");
      const current = statuses.get(threadId);
      if (!turnId && current?.active && current.turnId && current.phase !== "submitted") return;
      if (isRetiredTurn(threadId, turnId) || (turnId && completedTurns.get(threadId)?.has(turnId))) return;
      protocolEventTimes.set(threadId, new Date().toISOString());
      reasoningBuffers.delete(threadId);
      observeLatency?.(method, params, threadId, turnId || current?.turnId, message.latencyAt);
      const { status: phase, error } = turnCompletion(params.turn);
      const failed = phase === "failed";
      const finalItems = Array.isArray(params.turn?.items)
        ? params.turn.items.filter(item => item.type === "agentMessage" && item.phase === "final_answer") : [];
      publish(threadId, {
        phase,
        turnId,
        label: failed ? "Codex 执行失败" : phase === "interrupted" ? "Codex 已中断" : "Codex 已完成",
        detail: error,
        hasFinalAnswer: current?.hasFinalAnswer ?? (finalItems.length
          ? finalItems.some(item => Boolean(String(item.text || "").trim())) : undefined),
        durationMs: Number.isFinite(params.turn?.durationMs) ? params.turn.durationMs : null,
      });
      rememberTurn(completedTurns, threadId, turnId || statuses.get(threadId)?.turnId || "");
      broadcastThreadEvent(threadId, { type: "sessions_changed", threadId });
      Promise.resolve(onTurnTerminal({ threadId, turnId, status: phase })).catch((error) => {
        console.warn(`[execution-tracker] terminal callback failed: ${error.message}`);
      });
      return;
    }
    const eventTurnId = turnIdFor(threadId, params, params.itemId || params.item?.id || "");
    if (isRetiredTurn(threadId, eventTurnId) && method !== "item/completed") return;
    if (!completedTurns.get(threadId)?.has(eventTurnId)) observeLatency?.(
      method, message.id == null ? params : { ...params, latencyRequestId:message.id }, threadId, eventTurnId, message.latencyAt);
    if (method === "error" || method === "warning") {
      if (eventTurnId && completedTurns.get(threadId)?.has(eventTurnId) && params.willRetry) return;
      const current = getStatus(threadId);
      const detail = method === "error" ? params.error?.message : params.message;
      if (!detail) return;
      const failed = method === "error" && !params.willRetry;
      publish(threadId, {
        phase: failed ? "failed" : current.phase,
        label: failed ? "Codex 执行失败" : current.label,
        active: failed ? false : current.active,
        turnId: params.turnId || current.turnId,
        detail: failed ? detail : current.detail,
        notices: [...new Set([...(current.notices || []), detail])],
        retryNotices: method === "error" && params.willRetry
          ? [...new Set([...(current.retryNotices || []), detail])] : current.retryNotices,
      });
      return;
    }
    const isCompletedTurn = Boolean(eventTurnId && completedTurns.get(threadId)?.has(eventTurnId));
    if (isCompletedTurn && method !== "item/completed") return;
    protocolEventTimes.set(threadId, new Date().toISOString());
    if (method === "thread/status/changed") {
      const status = params.status || {};
      const current = statuses.get(threadId);
      // An unscoped idle notification cannot prove that it belongs to the
      // current turn. The turn completion event or authoritative probe owns
      // the terminal transition once a turn has actually started.
      if (status.type === "idle" && current?.active && current.phase !== "submitted") return;
      const phase = threadPhase(status);
      if (phase === "working" && !current?.active && current?.phase !== "submitted") return;
      if (phase === "idle" && terminalPhases.has(current?.phase)) return;
      if (phase !== "unknown") publish(threadId, { phase, label: phaseLabels[phase] });
      return;
    }
    if (method === "item/started" && params.item?.type === "userMessage")
      questions.dismissAsync(threadId);
    if (method === "item/started") {
      const itemId = String(params.item?.id || "");
      if (itemId) rememberItemTurn(threadId, itemId, eventTurnId);

      const submissionId = protocolUserSubmission(params.item);
      if (submissionId) {
        const author = noticeAuthor(submissionId);
        if (author.authorId) publishSubmitted(broadcastThreadEvent, {
          threadId, submissionId, ...author, createdAt: new Date().toISOString(),
          text: messageFromThreadItem(params.item, registerMedia, eventTurnId)?.text || "",
        });
        broadcastThreadEvent(threadId, acceptedInputEvent(threadId, submissionId, eventTurnId));
      }
      const state = stateFromItem(params.item);
      // Phase-less assistant text is only provisionally final. Further work
      // on that same turn makes it progress, not a reason to skip recovery.
      const resumedWork = state && params.item.type !== "agentMessage" && eventTurnId
        && inferredFinal.get(threadId) === eventTurnId;
      if (resumedWork) inferredFinal.delete(threadId);
      if (state) publish(threadId, {
        ...state,
        ...(resumedWork && { hasFinalAnswer: false }),
        detail: detailFromItem(params.item),
        activity: activityFromItem(params.item),
      });
      return;
    }
    if (method === "item/completed") {
      const itemId = String(params.item?.id || "");
      if (itemId) rememberItemTurn(threadId, itemId, eventTurnId);
      if (params.item?.delivery === 'async' && !isCompletedTurn && !isRetiredTurn(threadId, eventTurnId)
          && !completedMessages.has(itemKey(threadId, itemId))) questions.open(message);

      if (params.item?.type === "agentMessage" && params.item.phase !== "commentary" && !isRetiredTurn(threadId, eventTurnId)) {
        const current = statuses.get(threadId);
        if (current && current.turnId === eventTurnId) {
          if (!params.item.phase && current.active) inferredFinal.set(threadId, eventTurnId);
          else inferredFinal.delete(threadId);
          const status = { ...current, hasFinalAnswer: Boolean(String(params.item.text || "").trim()), ...nextEventMetadata(threadId) };
          statuses.set(threadId, status);
          schedulePersist();
          broadcast(status);
        }
      }
      if (params.item?.type === "agentMessage") {
        const parsed = messageFromThreadItem({ ...params.item, type: "agentMessage" }, registerMedia, eventTurnId || statuses.get(threadId)?.turnId);
        const text = String(parsed?.text || "").trim();
        if ((text || parsed?.blocks?.length) && itemId) {
          const key = itemKey(threadId, itemId);
          const createdAt = messageTimes.get(key) || new Date().toISOString();
          messageTimes.set(key, createdAt);
          const turnId = eventTurnId || statuses.get(threadId)?.turnId || "";
          const message = { ...parsed, id: codexMessageId(turnId, itemId),
            itemId, turnId, role: "assistant", text: parsed?.text || "", phase: params.item.phase || "final_answer", createdAt, serverTimestamp: true };
          const goal = history.completedGoal(threadId);
          if (goal?.completionTurnId === turnId && message.phase === "final_answer") goal.completionMessageId = message.id;
          completedMessages.set(key, { threadId, message });
          historyChanged(threadId);
          schedulePersist();
          broadcastThreadEvent(threadId, { type: "assistant_message_completed", threadId, message });
          if (!isCompletedTurn && !isRetiredTurn(threadId, eventTurnId) && params.item.phase === "commentary") updateCommentary(threadId, text);

        }
      } else if (!isCompletedTurn && !isConversationItem(params.item)) completeActivity(threadId, params.item);
      if (isConversationItem(params.item)) broadcastThreadEvent(threadId, { type: "sessions_changed", threadId });
      return;
    }
    if (method === "item/reasoning/summaryTextDelta") {
      addReasoningSummary(threadId, params.itemId || "reasoning", params.delta);
      return;
    }
    // FEAT-001: transport remains realtime, but text is published only at item completion.
    if (method === "item/agentMessage/delta") return;
    const phase = waitingPhaseFor(method);
    if (!phase) return;
    if (phase === "waitingOnUserInput") {
      const current = statuses.get(threadId);
      if (current?.interruptionReason === "userStop" || (current?.turnId === eventTurnId && !current.active)) return;
      publish(threadId, {phase, label:phaseLabels[phase], turnId:eventTurnId});
      questions.open(params.turnId ? message : {...message, params:{...params, turnId:eventTurnId}});
    } else publish(threadId, { phase, label: phaseLabels[phase] });
  };

  const getStatus = (threadId) => statuses.get(threadId) || {
    type: "execution_status",
    threadId,
    turnId: "",
    phase: "idle",
    label: "Codex 已就绪",
    detail: "",
    commentary: "",
    streamingItemId: "",
    streamingText: "",
    activities: [],
    active: false,
    startedAt: null,
    updatedAt: null,
    durationMs: null,
    lastEventAt: null,
    lastProbeAt: null,
    eventEpoch,
    eventSeq: 0,
  };

  const handleHealthState = (event = {}) => {
    const threadId = event.threadId;
    if (!threadId) return;
    const lastProbeAt = new Date().toISOString();
    if (event.phase === "healthy") {
      const current = statuses.get(threadId);
      if (current) {
        statuses.set(threadId, { ...current, lastProbeAt });
        schedulePersist();
      }
      return;
    }
    if (event.phase === "authoritative") {
      const current = statuses.get(threadId);
      if (event.status?.type === "idle" && current?.active) {
        publish(threadId, {
          phase: event.finalAnswerCompleted ? "completed" : "idle",
          label: event.finalAnswerCompleted ? "Codex 已完成" : "Codex 已就绪",
          active: false,
          lastProbeAt,
        });
      } else {
        reconcile(threadId, event.status);
      }
      return;
    }
    if (event.phase === "checking") {
      publish(threadId, {
        phase: "unknown",
        label: "暂时没有新输出，正在确认状态",
        detail: "正在确认 Codex 是否仍在运行",
        active: true,
        lastProbeAt,
      });
      return;
    }
    if (event.phase === "recovering") {
      publish(threadId, {
        phase: "recovering",
        label: "Codex 连接异常，正在恢复",
        active: true,
        lastProbeAt,
      });
      return;
    }
    if (event.phase === "recovered" || event.phase === "exited") {
      // Idle threads were not running anything the user needs to hear about.
      if (event.phase === "exited" && !statuses.get(threadId)?.active) return;
      publish(threadId, {
        phase: "interrupted",
        label: event.phase === "recovered" ? "连接已恢复，上一任务已中断" : "Codex 进程已退出，上一任务已中断",
        active: false,
        lastProbeAt,
      });
      broadcastThreadEvent(threadId, { type: "sessions_changed", threadId });
      return;
    }
    if (event.phase === "failed") {
      publish(threadId, {
        phase: "systemError",
        label: "Codex 自动恢复失败",
        detail: event.error instanceof Error ? event.error.message : String(event.error || ""),
        active: false,
        lastProbeAt,
      });
    }
  };

  const reconcile = (threadId, authoritativeStatus) => {
    const current = statuses.get(threadId);
    if (!current?.active) return getStatus(threadId);
    const phase = threadPhase(authoritativeStatus);
    if (phase !== "unknown") publish(threadId, { phase, label: phaseLabels[phase] });
    else {
      publish(threadId, {
        phase: "unknown",
        label: "状态暂时无法确认",
        detail: "实时状态暂时无法确认，可以等待自动恢复或手动停止后重试",
        active: true,
      });
    }
    return getStatus(threadId);
  };

  return {
    hasActiveGoal: threadId => activeGoals.has(threadId),
    knownFinishedTurn,
    canStartGoalTurn: (threadId, turnId) => activeGoals.has(threadId) && !knownFinishedTurn(threadId, turnId),
    hasPendingWork: (background = []) => activeGoals.size > 0 || [...statuses.values()].some(status => status.active
      && !background.some(run => run.threadId === status.threadId && run.turnId === status.turnId)),
    markSubmitted,
    recordUserStop,
    checkpointRestart, restartPending, resumeRestart,
    markFailed,
    publishStatus: (threadId, next) => publish(threadId, next),
    handleProtocolMessage,
    questions,
    handleHealthState,
    getStatus,
    acceptedTurn: (threadId, submissionId) => itemTurns.get(itemKey(threadId, "submission:" + submissionId)),
    ...history,
    restoreAfterCompaction(threadId, operation) {
      const current = statuses.get(threadId);
      if (!operation?.turnId || current?.turnId !== operation.turnId || current.active) return;
      const previous = operation.previous;
      if (!previous || previous.active || previous.turnId === current.turnId) return;
      const restored = { ...previous, ...nextEventMetadata(threadId), updatedAt: new Date().toISOString() };
      statuses.set(threadId, restored);
      schedulePersist();
      broadcast({ ...restored, restoredFromCompaction: operation.turnId });
    },
    reconcile,
    publishThreadEvent: broadcastThreadEvent,
    close() { questions.close(); return close(); },
  };
};
