let base = '';
let acceptsLegacy = true;

export function configureDeviceLinks(id, legacy) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw Error('设备路径格式错误');
  base = '/' + id;
  acceptsLegacy = Boolean(legacy);
}

export const deviceHome = () => base + '/';

export function chatUrl({ threadId, agentId, conversationId, messageId }) {
  if (!threadId) return;
  const query = new URLSearchParams({ thread: threadId });
  if (messageId !== undefined) {
    if (!validMessageLinkId(threadId) || !validMessageLinkId(messageId)) return;
    query.set('message', messageId);
  }
  if (agentId) query.set('agent', agentId);
  if (conversationId) query.set('conversation', conversationId);
  return deviceHome() + '?' + query;
}

export const taskChatUrl = task => chatUrl({
  threadId: task.runtime?.threadId || task.threadId,
  agentId: task.agentId,
  conversationId: task.conversationId,
});

export const groupUrl = roomId => deviceHome() + '?' + new URLSearchParams({ view: 'group', roomId });

const routeBase = 'https://negus.invalid';
export const validMessageLinkId = value => typeof value === 'string' && /^[\p{L}\p{N}_.:~%-]{1,240}$/u.test(value)
  && !/%(?![0-9a-f]{2})/i.test(value) && !/^(?:optimistic-|\.{1,2}$)/.test(value);

export function parseMessageLink(input, origins = []) {
  const fail = message => { throw Object.assign(Error(message), { statusCode: 400, publicWorkError: true }); };
  if (typeof input !== 'string' || input.length > 8192 || /[\\\p{Cc}]/u.test(input) || input.trim() !== input)
    fail('消息链接格式不正确');
  const relative = input.startsWith('/') && !input.startsWith('//');
  if (!relative && !/^https?:\/\//i.test(input)) fail('请使用本站消息链接');
  let url;
  try { url = new URL(input, routeBase); } catch { fail('消息链接格式不正确'); }
  if (relative ? url.origin !== routeBase : !origins.includes(url.origin)) fail('请使用本站消息链接');
  const scoped = url.pathname.startsWith(deviceHome());
  if (!scoped && !acceptsLegacy && !relative) fail('请使用当前设备的消息链接');
  const pathname = scoped ? url.pathname.slice(base.length) : url.pathname;
  const file = pathname === '/api/session/file';
  if (!file && pathname !== '/') fail('请使用本站消息链接');
  const params = url.searchParams;
  const single = (key, alias) => {
    if (params.getAll(key).length > 1 || (alias && params.has(alias))) fail('消息链接包含冲突参数');
    return params.get(key);
  };
  const threadId = single(file ? 'threadId' : 'thread', file ? 'thread' : 'threadId');
  const messageId = single(file ? 'messageId' : 'message', file ? 'message' : 'messageId');
  if (!validMessageLinkId(threadId) || !validMessageLinkId(messageId)) fail('消息链接缺少完整的对话或消息编号');
  single('agent');
  single('conversation', file ? undefined : 'conversationId');
  if (file) single('conversationId', 'conversation');
  return { threadId, messageId };
}
