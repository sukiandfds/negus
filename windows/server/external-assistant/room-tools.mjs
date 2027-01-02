import { groupUrl } from '../conversations/links.mjs';
import { assistantSource } from './project-data.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';
import { projectRoom, shareOrigin, transfer } from './room-transfer.mjs';
import { groupService, postGroupMessage, shareTargets } from '../group-chat/sharing.mjs';
import { maxUploadBytes, maxFiles } from '../media/attachment-limits.mjs';
import { isReasoningEffort } from '../models/reasoning-efforts.mjs';

export function registerRoomTools({ deps, register, select, id, rooms, workError,
  employees, write, request, resolveTask }) {
  const { roomDirectory, multiAgentDirectory } = deps;
  const local = (project, roomId, writable = false) => {
    const room = projectRoom(deps, project.projectId, roomId);
    if (writable && room.info().archived) throw workError('群聊已归档，请先恢复');
    return room;
  };
  const publicMessage = message => ({
    ...select(message, ['id','type','sequence','text','createdAt','editedAt','editedBy','sharedBy','agentId','targetAgentIds','authorId',
      'authorName','failure','phase','replyTo','artifactIds','workId','sourceTaskId']),
    attachments: (message.attachments || []).map(file => select(file, ['id','name','mimeType','htmlPreview'])),
  });
  const members = z.array(id).max(100);
  const name = z.string().trim().min(1).max(120);
  const text = z.string().trim().min(1).max(12000);
  const describe = room => ({ ...room, url: groupUrl(room.id) });
  const roster = room => {
    const { members, agents, activeWorks } = room.snapshot();
    return { members, activeWorks, agents: agents.map(agent => select(agent,
      ['id','name','modelProviderId','model','reasoningEffort','active','phase','label','detail','updatedAt'])) };
  };
  function checkMembers(p, projects, requested) {
    const allowed = employees(p, projects);
    if (requested.some(employee => !allowed.has(employee))) throw denied();
  }
  register('room_list', '列出项目群、创建者和群链接，指定群编号查看员工及在线状态。', { room: id.optional() }, async (a, p) => {
    if (!a.room) return { rooms: rooms(p).map(describe) };
    const room = local(p, a.room);
    return { rooms: [describe(room.info())], ...roster(room) };
  });
  register('room_messages', '查看群成员和历史，按日期或序号定位，使用 next 向前翻页或 after 续读。', {
    room: id, cursor: z.int().positive().optional(), after: z.int().nonnegative().optional(),
    around: z.int().positive().optional(), date: z.iso.date().optional(),
    limit: z.int().min(1).max(100).default(60),
  }, async (a, p) => {
    const room = local(p, a.room);
    const page = room.getMessagePage({ beforeSequence: a.cursor, afterSequence: a.after, aroundSequence: a.around, date: a.date, limit: a.limit });
    return { ...page, messages: page.messages.map(publicMessage), room: describe(room.info()), ...roster(room),
      next: page.hasOlder ? page.oldestSequence : null };
  });
  register('room_state_get', '查看群聊的共享目标、用户原话决定及替代撤回、未决风险、停写状态、任务成果，以及每个成员的已读序号和未读缺口。', {
    room: id,
  }, async (a, p) => {
    const room = local(p, a.room);
    return {
      room: describe(room.info()),
      shared: room.sharedState(),
      readProgress: room.contextProgress(),
      ...roster(room),
    };
  });
  write('room_create', '在项目中新建群聊，名称和员工均可省略。', { name: z.string().trim().max(120).optional(), members: members.default([]) },
    async (a, p, projects, ctx) => {
      checkMembers(p, projects, a.members);
      return { room: describe(await roomDirectory.create({ requestId: request(p, ctx, 'room_create'),
        name: a.name, projectId: p.projectId, agentIds: a.members }, assistantSource(p, ctx).actor)) };
    });
  write('room_update', '修改自建群名称、成员名单或归档状态。', {
    room: id, name: name.optional(), archived: z.boolean().optional(), members: members.optional(),
  }, async (a, p, projects) => {
    const room = local(p, a.room);
    if (a.members) checkMembers(p, projects, a.members);
    const patch = { name: a.name, archived: a.archived, agentIds: a.members };
    return { room: describe(await roomDirectory.update(room.info().id, patch)) };
  });
  write('room_presence', '更新本助手自己的在线状态。', { room: id, state: z.enum(['online','offline']) },
    async (a, p, _, ctx) => {
      const room = local(p, a.room, true);
      const { actor } = assistantSource(p, ctx);
      if (a.state === 'offline') room.leaveMember(actor.id);
      else room.touchMember(actor.id, actor.name);
      return { member: actor.id, state: a.state };
    });
  write('room_post', '以本助手身份发送内部群消息。可附项目文件，点名员工或使用群选择器；按消息编号在 task_list 查看任务。', {
    room: id, text: text.optional(), replyTo: id.optional(), mentions: members.default([]), files: z.array(id).max(maxFiles).default([]),
  }, async (a, p, _, ctx) => {
    const room = local(p, a.room, true);
    const assistant = assistantSource(p, ctx);
    const files = [...new Set(a.files)].map(id => deps.locate(p, id));
    if (files.some(({ version }) => version.size > maxUploadBytes)) throw workError('每个群附件最大 20 MiB');
    for (const { entry } of files) await deps.readFile(p, entry.id);
    const result = await postGroupMessage(room, groupService(multiAgentDirectory, room), {
      requestId: request(p, ctx, 'room_post'), agentIds: a.mentions, assistant, actor: assistant.actor,
      text: a.text || '', attachments: files.map(file => file.entry), replyTo: a.replyTo && { id: a.replyTo },
    });
    return { ...result, message: publicMessage(result.message), accepted: true };
  });
  write('room_state_update', '更新当前群的共享协作状态。决定、改口、撤回必须引用用户本人的消息并逐字给 quote；助手归纳只能记风险或待确认，不能写成用户决定。hold 会暂停当前目标后续写入并中断在途任务。', {
    room: id,
    action: z.enum(['decision_record', 'decision_withdraw', 'risk_open', 'risk_resolve', 'hold', 'clear_hold', 'goal_set', 'goal_end']),
    text: z.string().trim().min(1).max(2000).optional(),
    quote: z.string().trim().min(1).max(2000).optional(),
    sourceMessage: id.optional(),
    supersedes: id.optional(),
    decision: id.optional(),
    risk: id.optional(),
    kind: z.enum(['risk', 'blocker', 'question']).optional(),
    reason: z.string().trim().max(500).optional(),
    goalTitle: z.string().trim().min(1).max(240).optional(),
    constraints: z.string().trim().max(9600).optional(),
    goalId: id.optional(),
  }, async (a, p, _, ctx) => {
    const room = local(p, a.room, true);
    const actor = assistantSource(p, ctx).actor;
    const sourceMessageId = a.sourceMessage || undefined;
    let change;
    if (a.action === 'decision_record') {
      change = {
        action: 'decision_record', text: a.quote || a.text, quote: a.quote || a.text,
        sourceMessageId, supersedes: a.supersedes,
      };
    } else if (a.action === 'decision_withdraw') {
      change = { action: 'decision_withdraw', decision: a.decision, sourceMessageId, quote: a.quote || a.text };
    } else if (a.action === 'risk_open') {
      change = { action: 'risk_open', text: a.text, kind: a.kind || 'risk', sourceMessageId };
    } else if (a.action === 'risk_resolve') {
      change = { action: 'risk_resolve', risk: a.risk, sourceMessageId };
    } else if (a.action === 'hold' || a.action === 'clear_hold') {
      change = { action: a.action, active: a.action === 'hold', reason: a.reason, sourceMessageId, goalId: a.goalId };
    } else if (a.action === 'goal_set') {
      change = {
        action: 'goal', mode: 'create', title: a.goalTitle || a.text, constraints: a.constraints || '',
        sourceMessageId, inferred: false,
      };
    } else {
      change = { action: 'goal', mode: 'end', goalId: a.goalId, sourceMessageId };
    }
    const result = await groupService(multiAgentDirectory, room).updateShared(change, actor);
    return { result, shared: room.sharedState(), readProgress: room.contextProgress() };
  });
  write('room_message_edit', '编辑指定群里的用户消息，保留原作者并记录编辑者。', { room: id, message: id, text, expectedText: z.string().max(12000).optional() }, async (a, p, _, ctx) => {
    const room = local(p, a.room, true);
    return { message: publicMessage(await room.editMessage(a.message, { actor: assistantSource(p, ctx).actor, text: a.text, expectedText: a.expectedText })) };
  });
  write('room_interrupt', '停止本项目指定群内的讨论。', { room: id }, async (a, p) => {
    return groupService(multiAgentDirectory, local(p, a.room)).interruptDiscussion();
  });
  write('room_model_set', '修改群内员工的模型和思考强度。', {
    room: id, employee: id, model: id, modelProviderId: id, effort: z.string().refine(isReasoningEffort).default(''),
  }, async (a, p) => {
    const room = local(p, a.room, true);
    const settings = { modelProviderId: a.modelProviderId, model: a.model, reasoningEffort: a.effort };
    return select(await groupService(multiAgentDirectory, room).updateAgentSettings(a.employee, settings), ['id','model','modelProviderId','reasoningEffort']);
  });
  const shareSource = { sourceRoom: id.optional(), thread: id.optional(), conversationId: id.optional() };
  register('room_share_targets', '按群和员工、员工会话或消息编号查看可分享的群。', {
    ...shareSource, employee: id.optional(), message: id.optional(),
  }, async (a, p, projects) => {
    const from = await shareOrigin(deps, a, p, projects);
    const targets = from.room ? shareTargets(roomDirectory, from.room, from.agent.id)
      : await deps.agentConversationStore.getShareTargets({ conversationId: from.binding.conversationId });
    const allowed = new Set(targets.rooms.map(r => r.id));
    const scope = new Set(projects.map(project => project.projectId));
    return { ...targets, rooms: roomDirectory.list()
      .filter(r => scope.has(r.projectId) && !r.archived && r.id !== a.sourceRoom && allowed.has(r.id))
      .map(({ id, name, projectId }) => ({ id, name, projectId })) };
  });
  function registerTransfer(operation, label, schema) {
    write(operation, label + '。', schema, async ({ project, requestId, ...args }, p, projects, ctx) => {
      args.deliveryId = request(p, ctx, operation);
      const result = await transfer(deps, operation, p, projects, args, ctx);
      return result.message ? { ...result, message: publicMessage(result.message) } : result;
    });
  }
  registerTransfer('room_share', '将员工已完成的回复按原署名分享到群', {
    ...shareSource, message: id, targetRoom: id, targetProject: id.optional(),
  });
  registerTransfer('room_forward', '把选中的群消息以本助手署名转发到群或对话', {
    sourceRoom: id, targetRoom: id.optional(), targetThread: id.optional(), targetProject: id.optional(),
    messages: z.array(id).min(1).max(50).transform(ids => [...new Set(ids)]),
  });
  write('room_notice', '以本助手身份发布内部通知，可引用本项目任务；通知不唤醒员工。', {
    room: id, text, sourceTask: id.optional(),
  }, async (a, p, _, ctx) => {
    const room = local(p, a.room, true);
    if (a.sourceTask) resolveTask(p, a.sourceTask);
    const { actor } = assistantSource(p, ctx);
    const message = await room.addMessage({
      type: 'human', authorId: actor.id, authorName: actor.name, clientMessageId: request(p, ctx, 'room_notice'),
      text: a.text, sourceTaskId: a.sourceTask,
    });
    return { message: publicMessage(message) };
  });
}
