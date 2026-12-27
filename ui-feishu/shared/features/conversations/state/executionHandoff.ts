import { isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
import type { SessionMessage } from "../model/types";
import type { ExecutionStatus } from "../../execution/model/types";

export const executionHandoff = (threadId: string, messages: SessionMessage[], status: ExecutionStatus) => {
  // The queue is rendered separately. A new local request can be replaced by
  // persisted history before execution catches up. A failed send restores the result.
  let superseded = false;
  if (status.phase === "completed" && status.threadId === threadId) {
    let newerUser = false;
    for (let i = messages.length - 1; i >= 0; i--) {
      const row = messages[i];
      const turn = row.protocolTurnId || row.turnId;
      if (turn && turn === status.turnId) {
        superseded = newerUser;
        break;
      }
      if (row.role !== "user" || row.deliveryState === "failed" || row.deliveryState === "occupied") continue;
      if (isOptimisticId(row.id) || row.deliveryState) {
        superseded = true;
        break;
      }
      newerUser = true;
    }
  }
  const confirmedRun = status.active && status.turnId && status.phase !== "unknown";
  const showExecution = !superseded && status.threadId === threadId && (Boolean(status.notices?.length)
    || (Boolean(status.startedAt || confirmedRun) && status.phase !== "idle" && status.phase !== "submitted"));
  const replies = showExecution ? messages.filter(message => message.role === "assistant"
    && Boolean(status.turnId) && (message.protocolTurnId || message.turnId) === status.turnId) : [];
  const historyConfirmsNoReply = status.hasFinalAnswer !== true && messages.some(message =>
    Boolean(status.turnId) && (message.protocolTurnId || message.turnId) === status.turnId
    && message.turnStatus === "completed" && message.turnHasFinalAnswer === false);
  const waitingForReply = showExecution && status.phase === "completed" && status.hasFinalAnswer !== false
    && !historyConfirmsNoReply && !replies.some(message => message.phase === "final_answer" && !message.superseded);
  const latestReplyAt = replies.reduce<string | undefined>((latest, message) => {
    if (!message.createdAt || !Number.isFinite(Date.parse(message.createdAt))) return latest;
    return !latest || Date.parse(message.createdAt) > Date.parse(latest) ? message.createdAt : latest;
  }, undefined);
  return { showExecution, waitingForReply, latestReplyAt };
};
