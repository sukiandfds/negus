import type { SessionMessage } from "../../conversations/model/types";
import type { ThreadGoal } from "./types";

export function completedGoalMessageId(messages: SessionMessage[], goal?: ThreadGoal | null): string | null {
  if (goal?.status !== "complete" || !goal.completionTurnId) return null;
  const replies = messages.filter(message => message.turnId === goal.completionTurnId
    && message.role === "assistant" && message.phase !== "commentary" && message.turnStatus === "completed");
  if (goal.completionMessageId) return replies.find(message => message.id === goal.completionMessageId)?.id ?? null;
  return replies.at(-1)?.id ?? null;
}
