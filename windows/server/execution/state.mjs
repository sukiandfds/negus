import { messageBlocks } from "../conversations/conversation-copy.mjs";
import { randomUUID } from "node:crypto";
import { createJsonWriter, readStateFileSync } from "../persistence/json-file.mjs";

const supplemental = message => message.source === "native-goal" || message.source === "native-answer" || message.source === "interrupted-steer";

export const itemKey = (threadId, itemId) => `${threadId}:${itemId}`;

export const completedNotices = (status) => (status.notices || []).filter(notice =>
  !(status.retryNotices || []).includes(notice) && !/^Reconnecting\b/iu.test(notice));

export function createExecutionState(stateFile) {
  const eventEpoch = randomUUID();
  const statuses = new Map();
  const completedMessages = new Map();
  const completedGoals = new Map();
  const historyRevisions = new Map();
  const historyChanged = threadId => historyRevisions.set(threadId, (historyRevisions.get(threadId) || 0) + 1);
  const messageTimes = new Map();
  let restart;
  let persistTimer;
  if (stateFile) {
    const stored = readStateFileSync(stateFile, { statuses: [] },
      state => Array.isArray(state.statuses) && state.statuses.every(status => status?.threadId));
    restart = stored.restart;
    for (const entry of stored.completedGoals || []) completedGoals.set(...entry);
    for (const entry of stored.messageTimes || []) messageTimes.set(...entry);
    for (const entry of stored.completedMessages || []) { completedMessages.set(...entry); historyChanged(entry[1].threadId); }
    for (const status of stored.statuses) {
      const needsRestartNormalization = status.phase === "systemError"
        && status.label === "Codex 自动恢复失败";
      const userStopped = status.interruptionReason === "userStop";
      statuses.set(status.threadId, status.active || needsRestartNormalization ? {
        ...status,
        phase: "interrupted",
        label: userStopped ? "Codex 已中断" : "项目服务已重启，上一任务已中断",
        interruptionReason: userStopped ? "userStop" : "serviceRestart",
        notices: userStopped ? status.notices : [...new Set([...(status.notices || []), "项目服务已重启，上一任务已中断"])],
        active: false,
        streamingItemId: "",
        streamingText: "",
        eventEpoch,
        eventSeq: 0,
      } : { ...status, ...(status.phase === "completed" ? { notices: completedNotices(status), retryNotices: [] } : {}), eventEpoch, eventSeq: 0 });
    }
  }

  const writer = createJsonWriter(stateFile, () => ({
    version: 2,
    messageTimes: [...messageTimes],
    completedMessages: [...completedMessages],
    completedGoals: [...completedGoals],
    restart,
    statuses: [...statuses.values()].filter((status, i) => i >= statuses.size - 50 ||
      restart?.turns.some(([id]) => id === status.threadId)),
  }));
  const checkpointRestart = async (job, ownsThread) => {
    const turns = [...statuses.values()].filter(s => s.active && s.turnId && !s.hasFinalAnswer &&
      s.interruptionReason !== 'userStop' && !['waitingOnApproval', 'waitingOnUserInput'].includes(s.phase) &&
      !ownsThread?.(s.threadId)).map(s => [s.threadId, s.turnId]);
    restart = { job, turns };
    await writer.persist();
  };
  const restartPending = (threadId, turnId) => restart?.turns.some(([id, turn]) => id === threadId && turn === turnId);
  const resumeRestart = async (job, queue) => {
    if (!restart || restart.job !== job) return;
    const { turns } = restart;
    if (queue) {
      await Promise.all(turns.map(async ([threadId, turnId]) => {
        if (!canContinue(statuses.get(threadId), turnId)) return;
        const submissionId = `restart:${job}:${threadId}:${turnId}`;
        // Internal recovery trigger only; queue/history projections hide restart: submissions.
        await queue.enqueue({ threadId, text: '继续', explicit: true, restartTurnId: turnId,
          submissionId, stableDispatchId: submissionId, fingerprint: submissionId });
      }));
    }
    restart = undefined;
    await writer.persist();
  };
  const persist = () => stateFile && writer.persist()
    .catch(error => console.warn(`[execution-tracker] state persistence failed: ${error.message}`));

  const schedulePersist = () => {
    if (!stateFile) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => void persist(), 200);
    persistTimer.unref?.();
  };

  const close = async () => {
    clearTimeout(persistTimer);
    await persist();
  };

  const history = {
    rememberInterruptedInput({ threadId, submissionId, result, delivery, createdAt }, turnId) {
      const id = result.body.submissionId || submissionId;
      if (completedMessages.has(itemKey(threadId, id))) return;
      const { text, attachments } = delivery;
      history.recordMessage(threadId, { id, submissionId: id, turnId, role: "user", text,
        ...(id !== submissionId && { queueSubmissionId: submissionId }),
        createdAt, serverTimestamp: true, source: "interrupted-steer",
        turnStatus: "interrupted", blocks: messageBlocks({ id, text, attachments }) });
    },
    supplementalMessages(threadId) {
      const messages = [];
      for (const entry of completedMessages.values()) {
        if (entry.threadId === threadId && supplemental(entry.message)) messages.push(entry.message);
      }
      return messages;
    },
    completedGoal: threadId => completedGoals.get(threadId),
    rememberGoal(threadId, goal, turnId) {
      if (goal?.status === "complete") {
        const previous = completedGoals.get(threadId);
        const same = previous && previous.createdAt === goal.createdAt && previous.objective === goal.objective;
        const completionTurnId = (same && previous.completionTurnId) || turnId || statuses.get(threadId)?.turnId;
        const completed = { ...(same && previous), ...goal, completionTurnId };
        if (completionTurnId && !completed.completionMessageId) {
          for (const entry of completedMessages.values()) {
            const message = entry.message;
            if (entry.threadId === threadId && message.turnId === completionTurnId
              && message.role === "assistant" && message.phase === "final_answer") completed.completionMessageId = message.id;
          }
        }
        completedGoals.set(threadId, completed);
      } else if (!completedGoals.delete(threadId)) return;
      schedulePersist();
    },
    getHistoryRevision: threadId => historyRevisions.has(threadId) ? `${eventEpoch}:${historyRevisions.get(threadId)}` : "",
    recordMessage: (threadId, message) => {
      historyChanged(threadId);
      completedMessages.set(itemKey(threadId, message.itemId || message.id), { threadId, message });
      schedulePersist();
    },
    clearCompletedMessages: (threadId, removedTurns) => {
      historyChanged(threadId);
      for (const [key, { threadId: owner, message }] of completedMessages) {
        if (owner === threadId && (!supplemental(message)
          || (message.source === "interrupted-steer" && removedTurns?.has(message.turnId)))) completedMessages.delete(key);
      }
      schedulePersist();
    },
    completeSession: (session, append = false) => {
      if (!session) return session;
      const currentStatus = statuses.get(session.threadId);
      const visible = session.messages.filter(message => !(currentStatus?.active
        && message.role === "assistant" && message.turnId === currentStatus.turnId
        && !messageTimes.has(itemKey(session.threadId, message.itemId))));
      const messages = visible.map(message => {
        const createdAt = messageTimes.get(itemKey(session.threadId, message.role === "user" && message.submissionId ? `submission:${message.submissionId}` : message.itemId));
        const complete = completedMessages.get(itemKey(session.threadId, message.itemId));
        if (complete && message.text.length < complete.message.text.length) return { ...message, ...complete.message };
        if (complete && !currentStatus?.active) {
          completedMessages.delete(itemKey(session.threadId, message.itemId));
          schedulePersist();
        }
        return createdAt ? { ...message, createdAt, serverTimestamp: true } : message;
      });
      if (!append || !completedMessages.size) return { ...session, messages };
      const byItem = new Set(visible.map(message => message.itemId || message.id));
      const turns = new Set(messages.map(message => message.turnId));
      for (const entry of completedMessages.values()) {
        if (entry.threadId !== session.threadId || byItem.has(entry.message.itemId || entry.message.id)) continue;
        // Do not resurrect replies removed by editing/reverting an existing turn.
        const { turnId } = entry.message;
        if (supplemental(entry.message) || (!turns.has(turnId) && currentStatus?.turnId !== turnId)) continue;
        messages.push(entry.message);
        turns.add(turnId);
      }
      return { ...session, messages };
    },
  };

  return { statuses, completedMessages, history, historyChanged, messageTimes, eventEpoch, schedulePersist, persistNow: writer.persist, close,
    checkpointRestart, restartPending, resumeRestart };
}

export const canContinue = (status, turnId) => status?.turnId === turnId && !status.active &&
  status.phase === 'interrupted' && status.interruptionReason === 'serviceRestart' && !status.hasFinalAnswer;
