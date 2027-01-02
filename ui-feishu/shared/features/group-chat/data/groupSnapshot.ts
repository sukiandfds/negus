import { readCachedRecord, groupPreviews, openConversationCache, PREVIEW_SIZE } from "../../conversations/data/conversationSnapshot";
import { mergeHistory, mergeMessageList } from "../../conversations/state/historyMerge.ts";
import { createPendingAgentMessage, removePendingAgentMessages } from "./groupMessageState";
import { readValidStorage, writeStorage } from "../../../shared/state/storage";
import type { GroupMessage, GroupSnapshot } from "../model/types";

const storageKey = "negus-group-snapshot-v1";
const storageKeyFor = (roomId: string) => roomId
  && roomId !== "current-project"
  ? `${storageKey}:${encodeURIComponent(roomId)}`
  : storageKey;

const validSnapshot = (value: unknown): value is GroupSnapshot => {
  const snapshot = value as GroupSnapshot | null;
  return Boolean(
    snapshot?.room?.id
    && Array.isArray(snapshot.messages)
    && Array.isArray(snapshot.agents)
    && Array.isArray(snapshot.members),
  );
};

export const restoreActiveGroupWorks = (snapshot: GroupSnapshot): GroupSnapshot => ({
  ...snapshot,
  activeWorks: snapshot.activeWorks || [],
  messages: (snapshot.activeWorks || []).reduce(
    (messages, work) => messages.some((message) => message.workId === work.workId && message.phase !== "commentary")
      ? messages
      : mergeMessageList(messages, createPendingAgentMessage(work)),
    removePendingAgentMessages(snapshot.messages),
  ),
});

export const unfinishedGroupWorks = (works: GroupSnapshot["activeWorks"], messages: GroupMessage[]) => {
  const completedWorkIds = new Set(messages
    .filter((message) => !message.pending && message.workId && message.phase !== "commentary")
    .map((message) => message.workId));
  return (works || []).filter(work => !completedWorkIds.has(work.workId));
};

export const reconcileGroupSnapshot = (
  incoming: GroupSnapshot,
  current: GroupSnapshot | null,
  pendingMessages: GroupMessage[] = [],
): GroupSnapshot => {
  const preserveHistory = Boolean(current?.history?.date || current?.history?.hasNewer);
  const rows = preserveHistory ? current!.messages : mergeHistory(
    removePendingAgentMessages(current?.messages || []), incoming.messages, incoming.history?.hasOlder);
  const messages = mergeMessageList(pendingMessages, rows);
  return restoreActiveGroupWorks({
    ...incoming,
    messages,
    shared: incoming.shared || current?.shared,
    readProgress: incoming.readProgress || current?.readProgress,
    history: current?.history && (current.history.date || current.history.hasNewer)
      ? current.history
      : incoming.history,
    activeWorks: unfinishedGroupWorks(incoming.activeWorks, messages),
  });
};

export const readGroupSnapshot = (roomId = ""): GroupSnapshot | null => {
  const snapshot = groupPreviews.get(roomId) || readValidStorage(storageKeyFor(roomId), validSnapshot);
  return snapshot && (roomId === "current-project" || snapshot.room.id === roomId) ? restoreActiveGroupWorks(snapshot) : null;
};

export const restoreGroupPreview = (roomId: string) => readCachedRecord<GroupSnapshot>(["group", roomId]);
export const restoreGroupHistory = (roomId: string) => readCachedRecord<GroupSnapshot>(["group-history", roomId]);

export async function writeGroupSnapshot(snapshot: GroupSnapshot, full = true) {
  const id = snapshot.room.id;
  if (snapshot.history?.date || snapshot.history?.hasNewer) return;
  const tail = snapshot.messages.slice(-PREVIEW_SIZE);
  const head = { ...snapshot, messages: tail, history: snapshot.history && { ...snapshot.history,
    oldestSequence: tail[0]?.sequence || 0, hasOlder: snapshot.history.hasOlder || tail.length < snapshot.messages.length } };
  groupPreviews.set(id, full ? snapshot : head);
  if (typeof indexedDB === "undefined") return writeStorage(storageKeyFor(id), snapshot);
  try {
    const db = await openConversationCache();
    const store = db.transaction("metadata", "readwrite").objectStore("metadata");
    store.put(head, ["group", id]);
    if (full) {
      const key = ["group-history", id];
      const previous = store.get(key);
      previous.onsuccess = () => {
        const saved = previous.result as GroupSnapshot | undefined;
        const next = saved && snapshot.history?.hasOlder ? reconcileGroupSnapshot(snapshot, saved) : snapshot;
        store.put(next, key);
      };
    }
  } catch (error) { console.error("[negus:group-cache]", error); }
}
