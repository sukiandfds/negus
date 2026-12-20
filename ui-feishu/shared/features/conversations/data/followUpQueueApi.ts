import { latencySendMetadata } from "../realtime/latencyReceipts";
import { currentConversationId, withConversation } from "../../../shared/api/conversationScope";
import { executionApi } from "../../execution/data/executionApi";
import { fetchJson, postJson } from "../../../shared/api/http";
import type { FollowUpQueueItem } from "../model/followUpQueue";

interface FollowUpQueueResponse {
  threadId: string;
  item?: FollowUpQueueItem | (Omit<FollowUpQueueItem, "state"> & { state: "accepted" });
  items: FollowUpQueueItem[];
}

export const followUpQueueApi = {
  enqueue: async (threadId: string, text: string, attachmentIds: string[], submissionId: string, modelSettings?: { model: string; reasoningEffort: string }, conversationId = currentConversationId()) => {
    try {
      return await postJson<FollowUpQueueResponse>("/api/session/queue",
        withConversation({ threadId, text, attachmentIds, submissionId, latency:latencySendMetadata(threadId,submissionId), modelSettings }, conversationId));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      const receipt = await executionApi.submissionStatus(threadId, submissionId, undefined, conversationId);
      if (receipt.status === "unknown") throw error;
      return fetchJson<FollowUpQueueResponse>(`/api/session/queue?threadId=${encodeURIComponent(threadId)}`);
    }
  },
  action: (threadId: string, action: string, itemId: string, extra: Record<string, unknown> = {}) => postJson<FollowUpQueueResponse>(
    "/api/session/queue",
    { threadId, action, itemId, ...extra },
  ),
};
