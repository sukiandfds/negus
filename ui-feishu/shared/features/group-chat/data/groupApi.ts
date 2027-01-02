import { fetchJson, patchJson, postJson } from "../../../shared/api/http";
import type { GroupAgent, GroupInterruptResponse, GroupMessage, GroupMessagePage, GroupRoom, GroupRoomListResponse, GroupSendResponse, GroupSharedUpdateResponse, GroupSnapshot, StoredMember } from "../model/types";

import { PAGE_SIZE } from "../../conversations/data/conversationSnapshot";
const messageQuery = (roomId: string, params: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams(roomId ? { roomId } : {});
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  return query.toString();
};

export const groupApi = {
  rooms: (signal?: AbortSignal) => fetchJson<GroupRoomListResponse>("/api/group/rooms", signal),
  updateRoom: (roomId: string, patch: { name?: string; archived?: boolean }) => patchJson<{ room: GroupRoom }>("/api/group/rooms", { roomId, ...patch }),
  snapshot: (roomId = "", signal?: AbortSignal, limit = PAGE_SIZE) => fetchJson<GroupSnapshot>(`/api/group/snapshot?${messageQuery(roomId, { limit })}`, signal),
  messages: (roomId = "", params: Record<string, string | number | undefined> = {}, signal?: AbortSignal) => fetchJson<GroupMessagePage>(
    `/api/group/messages?${messageQuery(roomId, params)}`,
    signal,
  ),
  join: (member: StoredMember, roomId = "", signal?: AbortSignal) => postJson<StoredMember>("/api/group/join", {
    memberId: member.id,
    name: member.name,
    roomId,
  }, signal),
  presence: (member: StoredMember, roomId = "", signal?: AbortSignal) => postJson<StoredMember>("/api/group/presence", {
    memberId: member.id,
    name: member.name,
    roomId,
  }, signal),
  updateAgentSettings: (agentId: string, modelProviderId: string, model: string, reasoningEffort: string, roomId = "", signal?: AbortSignal) => postJson<GroupAgent>(
    "/api/group/agent-settings",
    { agentId, modelProviderId, model, reasoningEffort, roomId },
    signal,
  ),
  send: (member: StoredMember, roomId: string, text: string, clientMessageId: string, attachmentIds: string[] = [], replyTo: { id: string; authorName: string; text: string } | null = null, signal?: AbortSignal) => postJson<GroupSendResponse>(
    "/api/group/message",
    { memberId: member.id, authorName: member.name, roomId, text, attachmentIds, clientMessageId, replyTo },
    signal,
  ),
  edit: (member: StoredMember, roomId: string, messageId: string, clientMessageId: string, text: string, expectedText: string, signal?: AbortSignal) => patchJson<{ message: GroupMessage }>(
    "/api/group/message",
    { memberId: member.id, authorName: member.name, roomId, messageId, clientMessageId, text, expectedText },
    signal,
  ),
  forward: (member: StoredMember, sourceRoomId: string, targetRoomId: string, messageIds: string[], requestId: string) => postJson<GroupSendResponse>(
    "/api/group/forward",
    { memberId: member.id, authorName: member.name, sourceRoomId, targetRoomId, messageIds, requestId },
  ),
  shareTargets: (sourceRoomId: string, agentId: string) => fetchJson<{ agent: { id: string; name: string }; rooms: Array<{ id: string; name: string }> }>(
    `/api/group/share-targets?sourceRoomId=${encodeURIComponent(sourceRoomId)}&agentId=${encodeURIComponent(agentId)}`,
  ),
  share: (sourceRoomId: string, targetRoomId: string, messageId: string, requestId: string) => postJson<{ message: GroupMessage; deduplicated?: boolean }>(
    "/api/group/share",
    { sourceRoomId, targetRoomId, messageId, requestId },
  ),
  interrupt: (roomId = "", signal?: AbortSignal) => postJson<GroupInterruptResponse>(
    "/api/group/interrupt",
    { roomId },
    signal,
  ),
  setHold: (member: StoredMember, roomId: string, active: boolean, reason: string) => postJson<GroupSharedUpdateResponse>(
    "/api/group/shared",
    { memberId: member.id, roomId, action: active ? "hold" : "clear_hold", active, reason },
  ),
};
