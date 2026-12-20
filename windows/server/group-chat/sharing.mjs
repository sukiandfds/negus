import { createHash } from 'node:crypto';
import { groupForwardText } from '../conversation-forward/selection.mjs';

const fail = (message, statusCode = 409) => { throw Object.assign(Error(message), { statusCode }); };

export function groupService(directory, room) {
  const service = directory.get(room.info().id);
  if (!service) fail('该群聊的关联项目不可用');
  return service;
}

export async function postGroupMessage(room, service, { requestId, actor, assistant, text, replyTo, agentIds = [], attachments = [] }) {
  if (room.info().archived) fail('群聊已归档，请先恢复');
  if (replyTo?.id && !room.getMessage(replyTo.id)) fail('引用的群消息不存在', 404);
  if (agentIds.some(id => !room.getAgent(id))) fail('指定的员工不在群内', 400);
  if (text.length > 12000) fail('群消息超过长度上限', 413);
  if (!text && !attachments.length) fail('消息不能为空', 400);
  if (requestId.length > 80) fail('消息重试标识过长', 400);
  const member = room.touchMember(actor.id, actor.name);
  const result = await service.receive({ requestId, agentIds, assistant,
    message: { type: 'human', authorId: member.id, authorName: member.name, text, replyTo,
      targetAgentIds: agentIds, attachments: attachments.map(({ id, name, mimeType, url }) => ({ id, name, mimeType, url })) } });
  return room.listAgents().length ? result : { ...result, listening: true };
}

function validateTransfer(source, target, requestId) {
  if (!requestId || requestId.length > 100 || source.info().id === target.info().id)
    fail('分享请求标识无效或目标群与来源群相同', 400);
  if (target.info().archived) fail('目标群聊已归档');
}

export function shareTargets(directory, room, agentId) {
  const name = room.getAgent(agentId)?.name;
  const rooms = directory.list()
    .filter(target => target.id !== room.info().id && !target.archived)
    .map(({ id, name }) => ({ id, name }));
  return { agent: { id: agentId, name: name || agentId }, rooms };
}

export async function shareMessage(source, target, { messageId, requestId, expectedText, actor }) {
  validateTransfer(source, target, requestId);
  const message = source.getMessage(messageId);
  const agentId = message?.agentId;
  if (!message) fail('群消息不存在', 404);
  if (!agentId || message.type !== 'agent' || message.authorId !== agentId || message.failure)
    fail('请选择已完成的员工回复');
  if (!actor?.id) fail('缺少分享者身份', 400);
  if (!message.text.trim()) fail('消息没有可分享的文字');
  if (expectedText !== undefined && expectedText !== message.text) fail('原文已变更，请重新申请分享');
  if (message.text.length > 12000) fail('回复内容过长，无法带到其他群', 413);
  const clientMessageId = 'group-share:' + createHash('sha256').update(JSON.stringify([actor.id, requestId])).digest('hex');
  const shareSource = { roomId: source.info().id, messageId };
  const result = await target.addMessageWithStatus({
    type: 'agent', agentId, authorId: agentId, authorName: message.authorName, sharedBy: actor,
    text: message.text, preserveText: true, clientMessageId, shareSource,
  });
  if (result.message.text !== message.text || result.message.authorId !== agentId
    || result.message.shareSource?.roomId !== shareSource.roomId || result.message.shareSource?.messageId !== messageId) fail('请求编号已用于其他分享');
  return { message: result.message, deduplicated: !result.created };
}

export async function forwardMessages(source, target, service, { messageIds, requestId, actor, assistant, expectedText }) {
  validateTransfer(source, target, requestId);
  const text = groupForwardText(source.info().name, messageIds.map(id => source.getMessage(id)));
  if (expectedText !== undefined && expectedText !== text) fail('原文已变更，请重新申请转发');
  if (text.length > 12000) fail('转发内容超过群消息长度上限', 413);
  const targetRoomId = target.info().id;
  const sourceRoomId = source.info().id;
  const clientMessageId = `group-forward:${requestId}`;
  const existing = target.findMessage({ authorId: actor.id, clientMessageId })
    || target.findMessage({ authorId: actor.id, clientMessageId: `group-forward:${targetRoomId}:${requestId}`.slice(0, 80) });
  if (existing) {
    if (existing.text !== text) fail('请求编号已用于其他转发');
    return { message: existing, execution: null, targetRoomId, sourceRoomId };
  }
  const result = await postGroupMessage(target, service, { requestId: clientMessageId, actor, assistant, text });
  return { ...result, targetRoomId, sourceRoomId };
}
