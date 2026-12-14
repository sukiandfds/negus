import { assistantRequestId } from '../tasks/assistant-work.mjs';
import { groupService, forwardMessages, groupForwardText, shareMessage } from '../group-chat/sharing.mjs';
import { assistantSource, missingProjectThread, projectsFor } from './project-data.mjs';
import { canSend } from './messages.mjs';
import { denied } from './access.mjs';

export function projectRoom(deps, projectId, id) {
  const room = deps.roomDirectory.get(id);
  if (!room || room.info().projectId !== projectId) throw denied();
  return room;
}

export async function shareOrigin(deps, a, p, projects) {
  if ([a.sourceRoom, a.thread, a.conversationId].filter(Boolean).length !== 1 || a.sourceRoom && !a.employee && !a.message)
    throw Object.assign(Error('请选择一个分享来源：群聊加员工或消息编号，或提供员工对话的 thread 或 conversationId。'), {
      statusCode: 400, publicWorkError: true,
    });
  if (a.sourceRoom) {
    const room = projectRoom(deps, p.projectId, a.sourceRoom);
    const message = a.message && room.getMessage(a.message);
    const agent = room.getAgent(a.employee || message?.agentId);
    if (!agent || (a.message && (message?.type !== 'agent' || message.agentId !== agent.id || message.authorId !== agent.id))) throw denied();
    return { room, agent: { id: agent.id, name: agent.name } };
  }
  const matches = c => a.thread ? c.threadId === a.thread : c.conversationId === a.conversationId;
  const owner = projects.find(project => project.conversations.some(matches));
  const row = owner?.conversations.find(matches);
  if (!row || (row.targetProjectId || owner.projectId) !== p.projectId) throw missingProjectThread(a.thread);
  const binding = await deps.agentConversationStore.resolve({ conversationId: a.conversationId, threadId: a.thread });
  if (binding.runtimeSessionId !== row.threadId || (binding.targetProjectId || owner.projectId) !== p.projectId) throw denied();
  return { binding, owner: owner.projectId };
}

export function transferTarget(deps, projects, a) {
  if (Boolean(a.targetRoom) === Boolean(a.targetThread)) throw denied();
  const projectId = a.targetProject || (a.targetRoom && deps.roomDirectory.get(a.targetRoom)?.info().projectId);
  const project = projects.find(p => projectId ? p.projectId === projectId : p.conversations.some(c => c.threadId === a.targetThread));
  if (!project) throw denied();
  if (a.targetRoom) {
    const room = projectRoom(deps, project.projectId, a.targetRoom);
    if (room.info().archived) throw denied();
    return { project, room };
  }
  const thread = project.conversations.find(c => c.threadId === a.targetThread);
  if (!canSend(thread, project.projectId)) throw denied();
  return { project, thread };
}

async function prepare(deps, operation, p, projects, params) {
  const { project, room, thread } = transferTarget(deps, projects, params);
  const from = operation === 'room_share' ? await shareOrigin(deps, params, p, projects)
    : { room: projectRoom(deps, p.projectId, params.sourceRoom) };
  const selected = params.messages ? params.messages.map(id => from.room.getMessage(id)) : [];
  if (selected.some(message => !message)) throw denied();
  let text;
  if (thread) {
    text = groupForwardText(from.room.info().name + '（群聊）', selected.sort((a, b) => a.sequence - b.sequence));
  } else if (operation === 'room_forward') {
    text = groupForwardText(from.room.info().name, selected);
  } else {
    if (!room.getAgent(from.agent?.id || from.binding.agentId)) throw denied();
    const message = from.room ? from.room.getMessage(params.message)
      : await deps.agentPublicationService.readSourceMessage(from.binding, params.message);
    text = message.text;
  }
  if ([deps.workspaceToken, deps.secret].some(value => value && text.includes(value))) throw denied();
  if (text.length > (thread ? 32000 : 12000))
    throw Object.assign(Error('文字超过目标会话的长度上限，请减少选中内容'), { publicWorkError: true });
  const address = room ? roomAddress(room.info()) : [thread.threadId, thread.title, thread.conversationId];
  const revision = assistantRequestId(from.owner, from.binding?.runtimeSessionId, from.agent?.id || from.binding?.agentId, text, address);
  return { project, room, thread, from, text, revision, address, target: [project.name, address[1], address[0]].filter(Boolean).join(' / ') };
}

const roomAddress = ({ id, name, agentIds }) => [id, name, agentIds];

async function deliver(deps, operation, params, prepared, ctx) {
  const { project, room, thread, from, text } = prepared;
  const requestId = params.deliveryId;
  if (thread) {
    return deps.museMessages.submit({ project: project.projectId, thread: thread.threadId, text,
      submissionId: requestId }, ctx,deps);
  }
  const checkRecipient = async () => {
    await ctx.checkGrant();
    if (JSON.stringify(roomAddress(room.info())) !== JSON.stringify(prepared.address)) throw denied();
  };
  if (from.binding) return deps.agentPublicationService.publish({
    requestId, roomId: room.info().id, messageId: params.message, conversationId: from.binding.conversationId,
    beforePublish(binding, message) {
      if (binding.agentId !== from.binding.agentId || binding.runtimeSessionId !== from.binding.runtimeSessionId || message.text !== text) throw denied();
      return checkRecipient();
    },
  });
  await checkRecipient();
  if (operation === 'room_forward') {
    const assistant = assistantSource(project, ctx);
    const service = groupService(deps.multiAgentDirectory, room);
    return forwardMessages(from.room, room, service, { requestId, messageIds: params.messages,
      actor: assistant.actor, assistant, expectedText: text });
  }
  return shareMessage(from.room, room, { requestId, messageId: params.message, expectedText: text });
}

export async function transfer(deps, operation, p, projects, params, ctx) {
  const prepared = await prepare(deps, operation, p, projects, params);
  const { project, target, revision } = prepared;
  if (project.projectId === p.projectId) return deliver(deps, operation, params, prepared, ctx);
  params.targetProject = project.projectId;
  return deps.requestApproval(p, ctx, { operation, target, revision, params,
    summary: `从 ${p.name} 跨项目${operation === 'room_share' ? '分享员工原文' : '转发'} ${params.messages?.length || 1} 条消息 · ${params.sourceRoom || params.thread || params.conversationId}` });
}

// The approval binds source text, author, recipient and roster. Never copy a
// freshly edited message or send under the identity of the approving user.
export async function executeRoomTransfer(deps, plan) {
  const { operation, params, projectId, actor, credentialId, callId, revision } = plan;
  const allows = id => deps.access.allows({ actor, credentialId, projectId: id });
  const checkGrant = async () => {
    if (!await allows(projectId) || !await allows(params.targetProject)) throw denied();
  };
  await checkGrant();
  const projects = await projectsFor(deps.directory,id=>id===projectId || id===params.targetProject);
  const p = projects.find(project => project.projectId === projectId);
  if (!p) throw denied();
  const prepared = await prepare(deps, operation, p, projects, params);
  if (prepared.revision !== revision || prepared.target !== plan.target) throw denied();
  if (prepared.from.owner && !await allows(prepared.from.owner)) throw denied();
  const result = await deliver(deps, operation, params, prepared, { actor, credentialId, callId, checkGrant });
  return { project: params.targetProject, message: result.message?.id, submissionId: result.submissionId };
}
