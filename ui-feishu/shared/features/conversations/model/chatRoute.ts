export function readRoute() {
  const params = new URLSearchParams(location.search);
  return {
    view: params.get('view') || '',
    roomId: params.get('roomId') || '',
    agentId: params.get('agent') || params.get('employeeId') || '',
    hasChat: Boolean(params.get('thread') || params.get('roomId') || params.get('conversation') || params.get('agent') || params.get('employeeId')),
  };
}

// A draft has no thread yet. Broadcast the selection only once it receives one.
export function navigateChat({ roomId, threadId, copy = false }: { roomId?: string; threadId?: string; copy?: boolean }) {
  const url = new URL(location.href);
  for (const key of ['roomId', 'thread', 'task', 'agent', 'conversation', 'employee', 'employeeId',
    'managerProjectId', 'managerProjectTitle', 'managerProjectPhase', 'managerProjectGoal']) url.searchParams.delete(key);
  if (roomId || copy) url.searchParams.delete('archived');
  if (roomId) url.searchParams.set('roomId', roomId);
  if (threadId) url.searchParams.set('thread', threadId);
  url.searchParams.set('view', roomId ? 'group' : 'conversation');
  history.pushState(copy ? null : {}, '', copy ? url.toString() : url.pathname + url.search);
  if (roomId || threadId) window.dispatchEvent(new Event('negus:navigate'));
}
