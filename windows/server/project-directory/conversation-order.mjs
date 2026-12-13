export const byLatest = (a, b) => (Date.parse(b.time || '') || 0) - (Date.parse(a.time || '') || 0);
export const conversationKey = (item) => item.roomId ? `group:${item.roomId}` : item.threadId || item.conversationId || item.id;
export const pinKey = (item) => item.main && item.agentId ? `employee:${item.agentId}` : conversationKey(item);
export const sortPinned = (items, times) => [...items].sort((a, b) =>
  (times.get(pinKey(b)) || 0) - (times.get(pinKey(a)) || 0) || byLatest(a, b));
