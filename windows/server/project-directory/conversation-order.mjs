import { latestTimestamp } from './directory-status.mjs';

// Employee main entries publish a body-only lastActivityAt, including for older clients.
export const mainMessageTime = (entry, session) => latestTimestamp([
  'latestMessageAt' in entry ? entry.latestMessageAt : entry.lastActivityAt,
  session?.latestMessageAt,
]);

// Aggregate project order can change even when both main threads have no messages.
const undatedKey = row => row.main && row.agentId || '';
export const byLatest = (a, b) => {
  const left = Date.parse(a.time || '') || 0, right = Date.parse(b.time || '') || 0;
  return right - left || (left ? 0 : undatedKey(a).localeCompare(undatedKey(b)));
};
export const conversationKey = (item) => item.roomId ? `group:${item.roomId}` : item.threadId || item.conversationId || item.id;
export const pinKey = (item) => item.main && item.agentId ? `employee:${item.agentId}` : conversationKey(item);
export const sortPinned = (items, times) => [...items].sort((a, b) =>
  (times.get(pinKey(b)) || 0) - (times.get(pinKey(a)) || 0) || byLatest(a, b));
