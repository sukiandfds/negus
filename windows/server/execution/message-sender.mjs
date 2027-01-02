import { AsyncLocalStorage } from 'node:async_hooks';

// Keep the authenticated origin across provider routing and retries, not across submissions.
const delivery = new AsyncLocalStorage();
export const withSender = (id, sender, send) => delivery.run({id, sender}, send);
export const webSender = {kind:'user', id:'user', name:'用户本人', source:'web'};
export const systemSender = source => ({kind:'system', id:'negus', name:'Negus 系统', source});
export function currentSender(id) {
  const scope = delivery.getStore();
  if (!scope) return webSender; // Direct web employee send.
  return scope.id === id ? scope.sender : {kind:'unknown', source:'unmatched'};
}

export function mcpSender(ctx, author) {
  const source = 'mcp';
  if (!ctx.runtime) return {kind:'external', id:author.authorId, name:author.authorName, source};
  const id = ctx.senderAgent || ctx.dotAgent;
  if (id) return {kind:'employee', id, name:id === 'negus-assistant' ? 'negus助手' : ctx.actor, source,
    ...(ctx.taskId && {taskId:ctx.taskId})};
  if (ctx.taskId) return {kind:'task', id:ctx.taskId, name:ctx.actor, source};
  return {kind:'assistant', id:ctx.dotOrigin || ctx.threadIds?.[0], name:ctx.actor, source};
}

export function reportSender(task, source) {
  return {kind:'task', id:task.id, name:task.agentName || task.employeeName || task.title,
    agentId:task.agentId || task.employeeId, source};
}

export function actorSender(actor, source, kind) {
  const id = actor?.id;
  if (!id) return {kind:'unknown', source};
  return {kind:kind || (id.startsWith('external:') ? 'external' : id.startsWith('assistant:') ? 'assistant'
    : id === 'user' ? 'user' : 'employee'), id, name:actor.name, source};
}

export function taskSender(task) {
  if (task.kind === 'continuation') return systemSender('continuation');
  if (task.resume) return systemSender('restart');
  const src = task.source || {};
  if (src.messageSender && (task.kind === 'assistant' || !task.parentTaskId))
    return {...src.messageSender, source:src.roomId ? 'group-mcp' : 'assignment-mcp'};
  if (src.roomId && !task.parentTaskId && task.kind !== 'delegation')
    return actorSender(src.actor, 'group', src.kind === 'assistant' ? 'external' : 'member');
  return actorSender(src.actor || (src.agentId && {id:src.agentId}), 'assignment');
}

// Only generated metadata goes into application context. Never serialize a grant or request.
const encode = ({kind,id,name,source,agentId,taskId,submission}) =>
  JSON.stringify({kind,id,name,source,agentId,taskId,submission}).replaceAll('<','\\u003c').replaceAll('>','\\u003e');
export function startWithSender({messageSender, ...params}) {
  const sender = messageSender || currentSender(params.clientUserMessageId);
  return {...params, additionalContext:{...params.additionalContext,
    'negus.sender':{kind:'application', value:encode(sender)}}};
}

// Bind removal to the same submission. Never scan quoted text or subsequent blocks.
export function stripSender(content, id) {
  if (!id || !Array.isArray(content)) return content;
  const [first, ...rest] = content;
  const text = typeof first === 'string' ? first : first?.text;
  if (typeof text !== 'string' || !text.startsWith('<negus.sender>')) return content;
  const match = /^<negus\.sender>([^\n<]+)<\/negus\.sender>\n ?/u.exec(text);
  if (!match) return content;
  try {
    if (JSON.parse(match[1])?.submission !== id) return content;
  } catch { return content; }
  const body = text.slice(match[0].length);
  return body ? [typeof first === 'string' ? body : {...first,text:body}, ...rest] : rest;
}

// turn/steer has no additionalContext. A dedicated first block scopes identity to this insertion.
export function steerWithSender({messageSender, ...params}) {
  const sender = messageSender || currentSender(params.clientUserMessageId);
  const header = {type:'text', text:'<negus.sender>'+encode({...sender,submission:params.clientUserMessageId})+'</negus.sender>\n', text_elements:[]};
  return {...params, input:[header, ...params.input]};
}
