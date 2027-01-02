import { taskSender } from '../execution/message-sender.mjs';
import path from 'node:path';
import { containsSubmittedInput } from '../conversations/message-identity.mjs';
import { steerTurn, turnOutcomes as terminalStates } from '../execution/protocol.mjs';
import { routeForTask } from '../tasks/model-policy.mjs';
import { inputFromAttachments } from '../conversations/attachment-input.mjs';
import { buildGroupSelectionContext, createGroupMessageSelector } from './group-message-selector.mjs';
import { createMessageInbox } from './message-inbox.mjs';
import { routeMessage } from './message-routing.mjs';
import { mentionedAgentIds } from './mentions.mjs';
import { activeGoalTasks } from './task-scope.mjs';

// Persist the message and selection before dispatch. Only steer turns within the same task.
export function createDiscussionIntake({ stateRoot, room, kernel, modelProviders, selectGroupAgent, clientFor, log,
  installationRoot, resolveAttachments, htmlDelivery, onHumanMessage = () => {}, applyControl = async () => null }) {
  const roomId = room.info().id;
  const selector = selectGroupAgent === false ? null : selectGroupAgent ||
    (modelProviders && createGroupMessageSelector({ modelProviders, tasks: kernel.summaries }).select);
  let dispatchQueue = Promise.resolve();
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
          intent: routing.intent || 'answer', control: routing.control || 'none',
          ...(routing.selection ? { selection: routing.selection } : {}) } };
      const currentGoalId = room.sharedState().goal?.id || '';
      const readOnly = routing.control === 'hold_goal' || routing.intent === 'read_only' || room.isHeld(currentGoalId);
      const enqueue = async () => kernel.enqueue({ requestKey,
        conversationId: roomId, lane: `${roomId}:${agentId}`, agentId, title: requestText, instructions: requestText,
        source: { ...source, goalId: currentGoalId, control: { readOnly } },
        publication: { role: 'reply' }, attachmentIds: attachments.map(file => file.id),
        ...await routeForTask(modelProviders, room.getAgent(agentId), {}, kernel.summaries()) });
      const previous = ledger.find(task => task.conversationId === roomId && task.agentId === agentId
        && task.inputs?.some(input => input.requestId === requestKey));
      if (previous && terminalStates.has(previous.state)) {
        tasks.push(previous);
        continue;
      }
      const active = previous || ledger.find(task => task.conversationId === roomId && task.agentId === agentId
        && ['queued', 'starting', 'recovering', 'running'].includes(task.state) && !task.cancelRequested
        && !task.parentTaskId && !task.resultOf && task.publication?.role !== 'owner-final');
      if (active) {
        const prior = active.inputs?.find(input => input.requestId === requestKey);
        if (active.state !== 'running' || !active.runtime.turnId) {
          if (!prior) {
            await kernel.recordInput(active.id, {
              actor: source.actor, messageSender:taskSender({source}), requestId: requestKey, submissionId: requestKey,
              messageId: sourceMessageId, text: requestText,
            });
            log({ event: 'group_message_queued', messageId: sourceMessageId, taskId: active.id, agentId });
          }
          tasks.push(active);
          continue;
        }
        log({ event: 'group_message_steered', messageId: sourceMessageId, taskId: active.id,
          agentId, role: active.publication?.role || 'reply' });
        const modelProviderId = active.runtime.modelProviderId || active.modelProviderId || 'current';
        const client = await clientFor({ modelProviderId });
        let delivered = prior?.accepted;
        if (prior && !delivered) {
          const history = await client.request('thread/read', { threadId: active.runtime.threadId, includeTurns: true });
          delivered = history.thread?.turns?.some(turn => containsSubmittedInput(turn.items, requestKey));
          if (!delivered) {
            const turn = history.thread?.turns?.find(turn => turn.id === active.runtime.turnId);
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
          await kernel.recordInput(active.id, { actor: source.actor, requestId: requestKey, submissionId: requestKey, messageId: sourceMessageId, turnId: active.runtime.turnId, text: requestText });
          try {
            await steerTurn(client, { messageSender:taskSender({source}), threadId: active.runtime.threadId, clientUserMessageId: requestKey, input }, active.runtime.turnId);
          } catch (error) {
            const failed = modelProviders?.executionRecords?.fail({ ...channel, modelProviderId, taskId: active.id,
              submissionId: sourceMessageId, threadId: active.runtime.threadId, turnId: active.runtime.turnId,
              model: active.runtime.model || active.model }, error);
            if (failed && error.code !== 'MODEL_CHANNEL_BALANCE') error.message = failed.reason;
            throw error;
          }
        }
        await kernel.acceptInput(active.id, requestKey);
        tasks.push(active);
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
      return (await room.addMessageWithStatus({ ...message, messageSender:assistant?.messageSender, attachments, clientMessageId: requestId })).message;
    },
    dispatch: async (input, message, intake) => {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const previous = dispatchQueue;
      dispatchQueue = previous.catch(() => {}).then(() => gate);
      await previous.catch(() => {});
      try {
      const { agents: members, messages } = room.snapshot();
      if (message.type === 'human') void onHumanMessage(message);
      // FEAT-002 2026-11-07: employees are optional, so a group may have nobody to wake.
      if (!members.length) return { agentIds: [], agentNames: [], status: 'listening' };
      const quoted = message.replyTo?.id
        ? room.getMessage(message.replyTo.id)
        : null;
      const replyAgentId = quoted?.type === 'agent'
        ? String(quoted.agentId || quoted.authorId || '').trim()
        : '';
      const explicitIds = mentionedAgentIds(message.text, members);
      const requestedIds = input.agentIds;
      const goal = room.sharedState().goal;
      const activeTasks = activeGoalTasks(kernel, room, goal?.id || '');
      const activeOwners = [...new Set(activeTasks.map(task => task.agentId).filter(agentId => room.getAgent(agentId)))];
      const stopIntent = /(?:^|[，,。；;！!\s])(?:先别改|先别动|先不改|先停(?:一下)?|停止(?:修改|写入)?|不要继续写|别再写|不要改了)(?=$|[，,。；;！!\s])/u
        .test(message.text || '');
      const directTargets = explicitIds.length ? explicitIds
        : replyAgentId ? [replyAgentId] : Array.isArray(requestedIds) ? requestedIds : [];
      const stopTargets = directTargets.length ? directTargets : activeOwners;
      const selectAgent = selector && (args => selector({
        ...args, origin: { threadId: roomId, submissionId: message.id },
      }));
      const selectForMessage = stopIntent && stopTargets.length
        ? async () => ({ agentIds: stopTargets, intent: 'control', control: 'hold_goal' })
        : selectAgent;
      const selectionContext = buildGroupSelectionContext({
        messages: messages.filter(candidate => candidate.id !== message.id),
        quoted,
        shared: room.sharedState(),
        activeWorks: room.snapshot().activeWorks,
      });
      const routing = { ...(intake.routing || await routeMessage({ text: message.text, members, explicitIds,
        requestedIds, replyAgentId, select: selectForMessage, context: selectionContext,
        log })) };
      if (stopIntent && routing.control === 'none') {
        routing.intent = 'control';
        routing.control = 'hold_goal';
        routing.ownerOverride = 'explicit_stop';
      }
      if (routing.reason === 'selected' && ['progress', 'control'].includes(routing.intent) && activeTasks.length) {
        if (activeOwners.length) {
          routing.agentIds = activeOwners;
          routing.ownerOverride ||= 'active_goal';
        }
      }
      if (!intake.routing) await intake.saveRouting(routing);
      let controlResult = null;
      if (routing.control && routing.control !== 'none') {
        try {
          controlResult = await applyControl({ kind: routing.control, message });
        } catch (error) {
          log({ event: 'group_control_failed', messageId: message.id, control: routing.control, error: error?.message || String(error) });
        }
      }
      if (routing.control === 'hold_goal' && controlResult?.stopVerified === false) {
        await room.addMessage({
          type: 'system', authorId: 'system', authorName: '系统',
          clientMessageId: `stop-unverified:${message.id}`, replyTo: { id: message.id },
          text: '停写请求已收到；后台任务进程退出仍待核实，当前没有确认停止。',
          failure: true,
        });
        log({ event: 'group_hold_unverified', messageId: message.id });
        return { agentIds: [], agentNames: [], status: 'stop-unverified' };
      }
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
      } finally {
        release();
      }
    },
    onError: async (entry, error) => { log({ event: 'message_dispatch_failed', intakeId: entry.id });
      await room.addMessage({ type: 'system', authorId: 'system', authorName: '系统', workId: `intake-error:${entry.id}`, failure: true,
        replyTo: entry.message ? { id: entry.message.id } : null, text: `消息未能交给员工：${error.message}` }); },
  });
}
