import type { ProjectInfo, SessionDetail, SessionSummary } from "../model/types";
import type { ContextStatus } from "../../context-management/model/types";
import type { ExecutionStatus, UserInputRequest } from "../../execution/model/types";
import type { ThreadGoal } from "../../goals/model/types";
import type { FollowUpQueueItem } from "../model/followUpQueue";
import { currentConversationId, resolveConversationId, conversationQuery, withConversation } from "../../../shared/api/conversationScope";
import { HttpError, fetchJson, postJson } from "../../../shared/api/http";

import { PAGE_SIZE } from "./conversationSnapshot";
import { isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
const fetchConversationJson = <T,>(pathname: string, signal?: AbortSignal): Promise<T> =>
  fetchJson<T>(pathname, AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(60000)]));

export type ConversationRead = {
  focus?: import('../../status-panel/focus/useFocus').Focus;
  deliveryMessages?: { id: string; submissionId: string; createdAt: string; text: string; attachments: import("../../../shared/model/media").MediaFile[];
    modelSettings?: import("../model/types").SubmissionModelSettings; state: "pending" | "failed"; error?: string }[];
  session?: SessionDetail | null; context?: ContextStatus; status: ExecutionStatus;
  goal?: ThreadGoal | null; queue: FollowUpQueueItem[]; input?: UserInputRequest | null;
  sourceRevision: string | null; historyFormatVersion?: number;
  refreshBody?: boolean;
  detailErrors?: Record<string, { message: string; statusCode: number }>;
};

export const conversationApi = {
  snapshot: async (threadId: string, sourceRevision: string, signal?: AbortSignal, conversationId = currentConversationId(threadId), limit = PAGE_SIZE): Promise<ConversationRead> => {
    let pathname = `/api/session?threadId=${encodeURIComponent(threadId)}&limit=${limit}&view=1${sourceRevision ? `&sourceRevision=${encodeURIComponent(sourceRevision)}` : ''}${conversationQuery(conversationId)}`;
    return fetchConversationJson<ConversationRead>(pathname, signal).catch(async error => {
      if (conversationId || !(error instanceof HttpError) || error.status !== 409) throw error;
      const binding = await resolveConversationId(threadId);
      if (!binding) throw error;
      pathname += conversationQuery(binding);
      return fetchConversationJson<ConversationRead>(pathname, signal);
    });
  },
  project: (signal?: AbortSignal) => fetchConversationJson<ProjectInfo>("/api/project", signal),
  sessions: (archived = false, signal?: AbortSignal) => fetchConversationJson<SessionSummary[]>(`/api/sessions?source=all${archived ? "&archived=1" : ""}`, signal),
  create: (model = "", projectRoot = "", modelProviderId = "", signal?: AbortSignal, reasoningEffort?: string, projectId?: string) => postJson<SessionSummary>("/api/session", { model, modelProviderId, projectRoot, projectId, reasoningEffort, createdBy: 'user' }, signal),
  rename: (threadId: string, name: string, signal?: AbortSignal) => postJson<SessionSummary>("/api/session/name", withConversation({ threadId, name }), signal),
  fork: (threadId: string, lastTurnId: string, signal?: AbortSignal) => postJson<{
    session: SessionSummary;
    sourceThreadId: string;
    forkedFromTurnId: string;
  }>("/api/session/fork", withConversation({ threadId, lastTurnId }), signal),
  revert: (threadId: string, beforeTurnId: string) => postJson<{ threadId: string }>("/api/session/revert", withConversation({ threadId, beforeTurnId })),
  deleteSessions: (ids:string[],stopTurnId?:string) => postJson<{results:{threadId:string;deleted:boolean;error?:string;stopTurnId?:string}[]}>('/api/session/delete',
    {targets:ids.map(threadId=>withConversation({threadId})),permanent:true,stopTurnId},AbortSignal.timeout(90000)),
  archive: (threadId: string, signal: AbortSignal = AbortSignal.timeout(60000)) => postJson<{ threadId: string; archived: boolean }>("/api/session/archive", withConversation({ threadId }), signal),
  unarchive: (threadId: string, signal?: AbortSignal) => postJson<SessionSummary>("/api/session/unarchive", withConversation({ threadId }), signal),
  message: (threadId: string, messageId: string, signal?: AbortSignal) => fetchConversationJson<SessionDetail>(
    `/api/session?${new URLSearchParams({ threadId, messageId })}${conversationQuery(currentConversationId(threadId))}`, signal,
  ),
  older(threadId: string, session: SessionDetail, signal?: AbortSignal, conversationId?: string): Promise<SessionDetail> {
    const page = session.nextCursor ? { cursor: session.nextCursor } : {
      beforeMessageId: session.messages.find(message => !isOptimisticId(message.id))?.id,
      before: session.nextBefore ?? undefined,
    };
    return conversationApi.session(threadId, page, signal, conversationId);
  },
  session: async (threadId: string, { before, cursor, beforeMessageId }: {
    beforeMessageId?: string;
    before?: number;
    cursor?: string;
  } = {}, signal?: AbortSignal, conversationId = currentConversationId(threadId)) => {
    conversationId ||= await resolveConversationId(threadId);
    const beforeQuery = before === undefined ? "" : `&before=${before}`;
    const anchorQuery = beforeMessageId ? `&beforeMessageId=${encodeURIComponent(beforeMessageId)}` : "";
    const cursorQuery = cursor === undefined ? "" : `&cursor=${encodeURIComponent(cursor)}`;
    return fetchConversationJson<SessionDetail>(
      `/api/session?threadId=${encodeURIComponent(threadId)}&limit=${PAGE_SIZE}${conversationQuery(conversationId)}${beforeQuery}${cursorQuery}${anchorQuery}`,
      signal,
    );
  },
};
