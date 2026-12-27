import { devicePath } from '../../../shared/device';
export function readRoute() {
  const params = new URLSearchParams(location.search);
  return {
    view: params.get('view') || '',
    roomId: params.get('roomId') || '',
    agentId: params.get('agent') || params.get('employeeId') || '',
    hasChat: Boolean(params.get('thread') || params.get('roomId') || params.get('conversation') || params.get('agent') || params.get('employeeId')),
  };
}

function withoutChat() {
  const url = new URL(location.href);
  for (const key of ['roomId', 'thread', 'message', 'task', 'agent', 'conversation', 'employee', 'employeeId',
    'managerProjectId', 'managerProjectTitle', 'managerProjectPhase', 'managerProjectGoal']) url.searchParams.delete(key);
  return url;
}

const mobileLayout = () => matchMedia('(max-width:760px), (max-width:1100px) and (orientation:portrait)').matches;

export function pushChatRoute(target: string, state: object | null) {
  target = devicePath(target);
  if (!mobileLayout()) return history.pushState(state, '', target);
  const chat = { ...state, mobileChat: true };
  if (history.state?.mobileChat) return history.replaceState(chat, '', target);

  // Keep one list entry beneath the chat, including on direct links.
  const home = withoutChat();
  for (const key of ['view', 'archived', 'details']) home.searchParams.delete(key);
  history.replaceState({ messageList: true }, '', home);
  history.pushState(chat, '', target);
}

export function prepareMobileChat() {
  const route = readRoute();
  if (mobileLayout() && !history.state?.mobileChat && route.view !== 'settings'
    && (route.hasChat || route.view === 'group')) pushChatRoute(location.href, history.state);
}

// A draft has no thread yet. Broadcast the selection only once it receives one.
export function navigateChat({ roomId, threadId, copy = false }: { roomId?: string; threadId?: string; copy?: boolean }) {
  const url = withoutChat();
  if (roomId || copy) url.searchParams.delete('archived');
  if (roomId) url.searchParams.set('roomId', roomId);
  if (threadId) url.searchParams.set('thread', threadId);
  url.searchParams.set('view', roomId ? 'group' : 'conversation');
  pushChatRoute(copy ? url.toString() : url.pathname + url.search, copy ? null : {});
  if (roomId || threadId) window.dispatchEvent(new Event('negus:navigate'));
}
