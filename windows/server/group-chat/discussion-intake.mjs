import path from 'node:path';
import { containsSubmittedInput } from '../conversations/message-identity.mjs';
import { steerTurn, turnOutcomes as terminalStates } from '../execution/protocol.mjs';
import { routeForTask } from '../tasks/model-policy.mjs';
import { inputFromAttachments } from '../conversations/attachment-input.mjs';
import { buildGroupSelectionContext, createGroupMessageSelector } from './group-message-selector.mjs';
import { createMessageInbox } from './message-inbox.mjs';
import { routeMessage } from './message-routing.mjs';
import { mentionedAgentIds } from './mentions.mjs';

// Persist the message and selection before dispatch. Only steer turns within the same task.
export function createDiscussionIntake({ stateRoot, room, kernel, modelProviders, selectGroupAgent, clientFor, log,
  installationRoot, resolveAttachments, htmlDelivery }) {
  const roomId = room.info().id;
  const selector = selectGroupAgent === false ? null : selectGroupAgent ||
    (modelProviders && createGroupMessageSelector({ modelProviders, tasks: kernel.summaries }).select);
  const enqueueDiscussion = async ({ agentIds, message, attachments = [], routing, assistant }) => {
    const { id: sourceMessageId, authorId, authorName } = message;
    const requestText = message.text || '请查看附件。';
    const tasks = [];
    const ledger = kernel.list().filter(task => task.source?.credentialId === assistant?.credentialId);
    for (const agentId of agentIds) {
      const requestKey = `message:${sourceMessageId}:${agentId}`;
      const source = { ...assistant, roomId, projectId: room.info().projectId, messageId: sourceMessageId,
        actor: { id: authorId, name: authorName },
        routing: { reason: routing.reason, explicit: routing.reason === 'explicit',
          ...(routing.selection ? { selection: routing.selection } : {}) } };
      const enqueue = async () => kernel.enqueue({ requestKey,
        conversationId: roomId, lane: `${roomId}:${agentId}`, agentId, title: requestText, instructions: requestText,
        source, publication: { role: 'reply' }, attachmentIds: attachments.map(file => file.id),
        ...await routeForTask(modelProviders, room.getAgent(agentId), {}, kernel.summaries()) });
      const previous = ledger.find(task => task.conversationId === roomId && task.agentId === agentId
        && task.inputs?.some(input => input.requestId === requestKey));
      const running = previous || ledger.find(task => task.conversationId === roomId && task.agentId === agentId
        && task.state === 'running' && !task.cancelRequested && task.runtime.turnId
        && !task.parentTaskId && !task.resultOf && task.publication?.role !== 'owner-final');
      if (running) {
        const prior = running.inputs?.find(input => input.requestId === requestKey);
        log({ event: 'group_message_steered', messageId: sourceMessageId, taskId: running.id,
          agentId, role: running.publication?.role || 'reply' });
        const modelProviderId = running.runtime.modelProviderId || running.modelProviderId || 'current';
        const client = await clientFor({ modelProviderId });
        let delivered = prior?.accepted;
        if (prior && !delivered) {
          const history = await client.request('thread/read', { threadId: running.runtime.threadId, includeTurns: true });
          delivered = history.thread?.turns?.some(turn => containsSubmittedInput(turn.items, requestKey));
          if (!delivered) {
            const turn = history.thread?.turns?.find(turn => turn.id === running.runtime.turnId);
            if (!turn || !terminalStates.has(turn.status)) throw Object.assign(Error('正在核对补充消息是否送达，请稍后重试'), { statusCode: 409 });
            tasks.push(await enqueue());
            continue;
          }
        }
        if (!delivered) {
          const files = resolveAttachments(attachments.map(file => file.id));
          if (files.length !== attachments.length) throw Object.assign(Error('补充消息附件不可用'), { statusCode: 400 });
          const input = await inputFromAttachments(requestText, files);
          const channel = modelProviders?.assertChannelAvailable?.(modelProviderId);
          await kernel.recordInput(running.id, { actor: source.actor, requestId: requestKey, submissionId: requestKey, messageId: sourceMessageId, turnId: running.runtime.turnId, text: requestText });
          try {
            await steerTurn(client, { threadId: running.runtime.threadId, clientUserMessageId: requestKey, input }, running.runtime.turnId);
          } catch (error) {
            const failed = modelProviders?.executionRecords?.fail({ ...channel, modelProviderId, taskId: running.id,
              submissionId: sourceMessageId, threadId: running.runtime.threadId, turnId: running.runtime.turnId,
              model: running.runtime.model || running.model }, error);
            if (failed && error.code !== 'MODEL_CHANNEL_BALANCE') error.message = failed.reason;
            throw error;
          }
        }
        await kernel.acceptInput(running.id, requestKey);
        tasks.push(running);
      } else {
        tasks.push(await enqueue());
      }
    }
    return { jobId: tasks[0]?.id, taskIds: tasks.map(task => task.id), agentIds, agentNames: agentIds.map(id => room.getAgent(id)?.name), status: 'queued' };
  };
  return createMessageInbox({ stateFile: path.join(stateRoot, 'inbox.json'),
    publish: async ({ input, id }) => {
      const { message, requestId, assistant } = input;
      const attachments = message.attachments?.map(file => {
        if (!assistant || !htmlDelivery || !/\.html?$/i.test(file.name)) return file;
        const [entry] = resolveAttachments([file.id]);
        const htmlPreview = entry && htmlDelivery.preview(entry, 'room:' + roomId + ':' + id, true);
        return htmlPreview ? { ...file, htmlPreview } : file;
      });
      return (await room.addMessageWithStatus({ ...message, attachments, clientMessageId: requestId })).message;
    },
    dispatch: async (input, message, intake) => {
      const { agents: members, messages } = room.snapshot();
      // FEAT-002 2026-11-07: employees are optional, so a group may have nobody to wake.
      if (!members.length) return { agentIds: [], agentNames: [], status: 'listening' };
      const quoted = message.replyTo?.id
        ? room.getMessage(message.replyTo.id)
        : null;
      const replyAgentId = quoted?.type === 'agent'
        ? String(quoted.agentId || quoted.authorId || '').trim()
        : '';
      const selectionContext = buildGroupSelectionContext({
        messages: messages.filter(candidate => candidate.id !== message.id),
        quoted,
      });
      const routing = intake.routing || await routeMessage({ text: message.text, members, explicitIds: mentionedAgentIds(message.text, members),
        requestedIds: input.agentIds, replyAgentId, select: selector && (args => selector({
          ...args, origin: { threadId: roomId, submissionId: message.id },
        })), context: selectionContext,
        log });
      if (!intake.routing) await intake.saveRouting(routing);
      log({ event: 'message_routed', messageId: message.id, agentIds: routing.agentIds, reason: routing.reason });
      if (routing.reason === 'selector-failed' || routing.reason === 'selector-unavailable') {
        await room.addMessage({ type: 'system', authorId: 'system', authorName: '系统',
          workId: `route-error:${message.id}`, replyTo: { id: message.id },
          text: routing.reason === 'selector-unavailable'
            ? '群聊选人服务未连接，本条消息没有交给员工。请配置选人模型，或直接 @具体员工。'
            : '群聊选人模型没有返回有效员工，本条消息没有交给员工。请重新发送，或直接 @具体员工。' });
        return { agentIds: [], agentNames: [], status: 'clarification' };
      }
      return enqueueDiscussion({ agentIds: routing.agentIds, message,
        attachments: input.message.attachments, routing, assistant: input.assistant });
    },
    onError: async (entry, error) => { log({ event: 'message_dispatch_failed', intakeId: entry.id });
      await room.addMessage({ type: 'system', authorId: 'system', authorName: '系统', workId: `intake-error:${entry.id}`, failure: true,
        replyTo: entry.message ? { id: entry.message.id } : null, text: `消息未能交给员工：${error.message}` }); },
  });
}
