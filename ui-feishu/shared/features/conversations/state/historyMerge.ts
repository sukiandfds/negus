import { isOptimisticId, mergeIdentified, clientKey, indexMessages } from "../../../../../windows/server/conversations/message-identity.mjs";

interface HistoryMessage {
  id: string; role?: string; type?: string; createdAt?: string; sequence?: number;
  submissionId?: string; itemId?: string; serverTimestamp?: boolean;
  sendModelSettings?: { model: string; reasoningEffort: string; continueCurrent?: boolean; initialOnly?: boolean };
}
export const historyReadIsStale = (current: number, requested: number) => current > requested;
const isOptimisticMessage = (message: HistoryMessage) => isOptimisticId(message.id);

const timestampOf = (message: HistoryMessage) => {
  const timestamp = Date.parse(message.createdAt || "");
  return Number.isFinite(timestamp) ? timestamp : null;
};

// FEAT-001: the timestamp beside a bubble is its chronological position.
export const compareMessageTime = (left: HistoryMessage, right: HistoryMessage) => {
  const a = timestampOf(left) ?? -Infinity;
  const b = timestampOf(right) ?? -Infinity;
  if (a !== b) return a < b ? -1 : 1;
  return (left.sequence ?? 0) - (right.sequence ?? 0)
    || (left.submissionId || left.itemId || left.id).localeCompare(right.submissionId || right.itemId || right.id);
};
export const orderMessageList = <T extends HistoryMessage>(messages: T[]) => [...messages].sort(compareMessageTime);

const mergeTimestamp = <T extends HistoryMessage>(current: T, incoming: T): T => ({
  ...incoming,
  ...(isOptimisticMessage(incoming) && current.sendModelSettings && !incoming.sendModelSettings && { sendModelSettings: current.sendModelSettings }),
  createdAt: current.serverTimestamp ? current.createdAt : incoming.createdAt || current.createdAt,
  serverTimestamp: current.serverTimestamp || incoming.serverTimestamp,
});

export const mergeMessageList = <T extends HistoryMessage>(baseMessages: T[], incoming: T[] | T) => {
  const incomingMessages = Array.isArray(incoming) ? incoming : [incoming];
  return orderMessageList(mergeIdentified([...baseMessages, ...incomingMessages], (current, incoming) => {
    if (isOptimisticMessage(incoming) && !isOptimisticMessage(current))
      return !current.createdAt && incoming.createdAt ? { ...current, createdAt: incoming.createdAt } : current;
    return mergeTimestamp(current, incoming);
  }));
};

const unresolvedOptimisticMessages = <T extends HistoryMessage>(incoming: T[], current: T[]) => {
  const receipts = new Map<string, number>();
  for (const message of incoming) {
    if (isOptimisticMessage(message) || (message.role !== "user" && message.type !== "human")) continue;
    const key = clientKey(message);
    if (key) receipts.set(key, (receipts.get(key) || 0) + 1);
  }
  return current.filter(message => {
    if (!isOptimisticMessage(message)) return false;
    const key = clientKey(message);
    const count = receipts.get(key) || 0;
    if (count) receipts.set(key, count - 1);
    return !count;
  });
};

export const mergeHistory = <T extends HistoryMessage>(current: T[], incoming: T[], hasMore = false): T[] => {
  const history = indexMessages(current);
  incoming = incoming.map(message => {
    const previous = history.find(message);
    return previous ? mergeTimestamp(previous, message) : message;
  });
  const incomingIds = new Set(incoming.map((message) => message.id));
  const firstOverlap = current.findIndex((message) => !isOptimisticMessage(message) && incomingIds.has(message.id));
  const olderPrefix = firstOverlap > 0
    ? current.slice(0, firstOverlap).filter((message) => !isOptimisticMessage(message))
    : [];
  const pending = unresolvedOptimisticMessages(incoming, current)
    .filter((message) => !incomingIds.has(message.id));
  const retained = hasMore && firstOverlap >= 0
    ? current.filter(message => !isOptimisticMessage(message)) : olderPrefix;
  const merged = mergeMessageList(retained, incoming);
  return pending.length ? mergeMessageList(merged, pending) : merged;
};
