import { currentConversationId } from "../../../shared/api/conversationScope";
import { deleteJson, postJson } from "../../../shared/api/http";
import type { SubmissionModelSettings } from "../../conversations/model/types";
import type { GoalResponse, GoalStatus, ThreadGoal } from "../model/types";

export const goalApi = {
  set: (threadId: string, patch: {
    objective?: string;
    status?: GoalStatus;
    tokenBudget?: number;
    attachmentIds?: string[];
    submissionId?: string;
    modelSettings?: SubmissionModelSettings;
    queue?: boolean;
  }, signal?: AbortSignal, conversationId = currentConversationId()) => postJson<GoalResponse | { queued: { id: string } }>(
    "/api/session/goal",
    { threadId, ...patch, ...(conversationId ? { conversationId } : {}) },
    signal,
  ),
  clear: (threadId: string, signal?: AbortSignal, conversationId = currentConversationId(),
    completion?: ThreadGoal, preserveCompletion = false) => deleteJson<GoalResponse>(
    "/api/session/goal",
    { threadId, ...(conversationId ? { conversationId } : {}), preserveCompletion,
      ...(completion && { completion: { createdAt: completion.createdAt, updatedAt: completion.updatedAt } }) },
    signal,
  ),
};
