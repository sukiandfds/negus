import { waitingPhaseFor } from "./protocol.mjs";
import { finalModelError } from "../models/model-execution-records.mjs";

export function turnIdFromMessage(message) {
  const params = message?.params;
  return String(params?.turnId || params?.turn?.id || params?.item?.turnId || "").trim().slice(0, 160);
}

export function clearEarlyEvents(submission) {
  if (!submission) return;
  submission.earlyEvents.length = 0;
  submission.earlyCompletionWithoutTurnId = null;
}

// Native events can arrive before turn/start returns the authoritative turn ID.
export function bufferEarlyEvent(submission, status, threadId, message) {
  if (!status.active || status.phase !== "submitted" || status.turnId
    || submission?.threadId !== threadId || submission.requestMethod !== "turn/start"
    || submission.boundTurnId || submission.replaying) return false;
  const { method } = message;
  const params = message.params || {};
  const item = params.item;
  const finalReply = method === "item/completed" && item?.type === "agentMessage"
    && (!item.phase || item.phase === "final_answer");
  const needsTurn = finalReply || method === "turn/started" || method === "item/agentMessage/delta";
  const turnId = turnIdFromMessage(message);
  if (needsTurn && !turnId) return true;
  if (method === "turn/completed" && !turnId) {
    submission.earlyCompletionWithoutTurnId ??= structuredClone(message);
    return true;
  }
  if (!needsTurn && method !== "turn/completed" && !waitingPhaseFor(method) && !finalModelError(method, params)) return false;
  submission.earlyEvents.push(structuredClone(message));
  return true;
}

export function replayEarlyEvents(submission, turnId, handle) {
  let completed = false;
  submission.replaying = true;
  try {
    for (const event of submission.earlyEvents) {
      const id = turnIdFromMessage(event);
      if (!id && waitingPhaseFor(event.method)) {
        const params = { ...event.params, turnId, turn: { ...event.params?.turn, id: turnId } };
        handle({ ...event, params }, true);
        continue;
      }
      if (id !== turnId) continue;
      if (event.method === "turn/completed") {
        if (completed) continue;
        completed = true;
      }
      handle(event, true);
    }
    if (!completed && submission.earlyCompletionWithoutTurnId) handle(submission.earlyCompletionWithoutTurnId, true);
  } finally {
    submission.replaying = false;
    clearEarlyEvents(submission);
  }
}
