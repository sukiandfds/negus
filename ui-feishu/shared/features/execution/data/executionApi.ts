import type { UserInputRequest } from "../model/types";
import type { SubmissionModelSettings } from "../../conversations/model/types";
import { latencySendMetadata } from "../../conversations/realtime/latencyReceipts";
import { fetchJson, postJson } from "../../../shared/api/http";
import { conversationQuery, withConversation, currentConversationId } from "../../../shared/api/conversationScope";

export interface SendMessageResult {
  threadId: string;
  turnId: string;
  status: string;
  migratedFromThreadId?: string;
  modelProviderId?: string;
}

export interface SubmissionStatusResult {
  threadId: string;
  submissionId: string;
  status: "accepted" | "pending" | "failed" | "unknown";
  turnId?: string;
  messageId?: string;
  modelSettings?: SubmissionModelSettings;
  modelProviderId?: string;
  error?: string;
}

export type SendMessageAttempt =
  | { outcome: "accepted"; result: SendMessageResult }
  | { outcome: "uncertain"; result: null }
  | { outcome: "failed"; result: null; error?: string };

interface InterruptResult {
  threadId: string;
  turnId?: string;
  pausedGoal?: boolean;
  goalWarning?: string;
  status: string;
}

export const executionApi = {
  sendMessage: (threadId: string, text: string, attachmentIds: string[] = [], submissionId = "", signal?: AbortSignal, conversationId = currentConversationId(threadId), retryUnaccepted = false, modelSettings?: SubmissionModelSettings) => postJson<SendMessageResult>(
    "/api/session/message",
    withConversation({ threadId, text, attachmentIds, submissionId, latency:latencySendMetadata(threadId,submissionId), ...(retryUnaccepted && { retryUnaccepted }), ...(modelSettings && { modelSettings }) }, conversationId),
    signal,
  ),
  submissionStatus: (threadId: string, submissionId: string, signal?: AbortSignal, conversationId = currentConversationId(threadId)) => fetchJson<SubmissionStatusResult>(
    `/api/session/submission?threadId=${encodeURIComponent(threadId)}&submissionId=${encodeURIComponent(submissionId)}${conversationQuery(conversationId)}`,
    signal ?? AbortSignal.timeout(8000),
  ),
  interrupt: (threadId: string, signal?: AbortSignal) => postJson<InterruptResult>(
    "/api/session/interrupt",
    withConversation({ threadId }),
    signal,
  ),
  review: (threadId: string, signal?: AbortSignal) => postJson<{ threadId: string; status: string }>(
    "/api/session/review",
    withConversation({ threadId }),
    signal,
  ),
  readQuestion: (threadId: string) => fetchJson<{request: UserInputRequest | null}>(
    `/api/session/user-input?threadId=${encodeURIComponent(threadId)}${conversationQuery(currentConversationId(threadId))}`
  ),
  editingQuestion: ({threadId, requestId, turnId}: UserInputRequest) =>
    postJson<{expiresAt:number}>("/api/session/user-input", withConversation({threadId, requestId, turnId, editing:true})),
  answerUserInput: (
    threadId: string,
    requestId: string | number,
    turnId: string,
    answers: Record<string, { answers: string[] }>,
    signal?: AbortSignal,
  ) => postJson<{ threadId: string; requestId: string | number; status: string }>(
    "/api/session/user-input",
    withConversation({ threadId, requestId, turnId, answers }),
    signal,
  ),
};
