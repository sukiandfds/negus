export function chatUrl({ threadId, agentId, conversationId }) {
  if (!threadId) return;
  const query = new URLSearchParams({ thread: threadId });
  if (agentId) query.set('agent', agentId);
  if (conversationId) query.set('conversation', conversationId);
  return '/?' + query;
}

export const taskChatUrl = task => chatUrl({
  threadId: task.runtime?.threadId || task.threadId,
  agentId: task.agentId,
  conversationId: task.conversationId,
});

export const groupUrl = roomId => '/?' + new URLSearchParams({ view: 'group', roomId });
