import { sourceTaskRows } from '../tasks/task-routes.mjs';
import { createGroupCoordination } from './coordination.mjs';
import { startFollowupRecovery } from './group-followup-recovery.mjs';
import { handoffConversationId, registerTaskThread, taskThreadOptions } from "../tasks/task-thread.mjs";
import { containsSubmittedInput } from "../conversations/message-identity.mjs";
import { startConversationThread, resumeConversationThread, waitingPhaseFor, interruptTurn } from "../execution/protocol.mjs";
import { taskStartupReceipt } from "../tasks/task-startup.mjs";
import { backgroundTaskRoute, routeForTask } from '../tasks/model-policy.mjs';
import path from 'node:path';
import { createTaskKernel, terminalStates } from '../tasks/task-kernel.mjs';
import { createNativeTaskRuntime } from '../tasks/native-task-runtime.mjs';
import { createTaskTools } from '../tasks/task-tools.mjs';
import { createDiscussionIntake } from './discussion-intake.mjs';
import { inputFromAttachments } from '../conversations/attachment-input.mjs';
import { conversationPrompt, employeeContext, workerInstructions } from '../conversations/conversation-prompt.mjs';
import { buildDiscussionPrompt, groupGuidance } from './discussion-prompt.mjs';
import { backgroundToolConfig, executionPolicy, turnExecutionPolicy } from '../execution/execution-policy.mjs';
import { followupTask } from '../tasks/task-followup.mjs';
import { migrateGroupAgentThread } from './model-handoff.mjs';

const clip = (value, length) => String(value || '').trim().slice(0, length);

export async function createGroupTaskService({ stateRoot, room, projectRoot, installationRoot = projectRoot, projectFor, employeeWorkRoots = {}, modelProviders,
  changingMembers = () => false, runtimeMcp,
  appServerClient, broadcast = () => {}, resolveAttachments = () => [], resolveArtifacts = () => [], onContextDelivered = async () => {}, bindings, agentTasks, queue, execution, registerSession, providerForThread = async () => null, transferThread, selectGroupAgent = null }) {
  const roomId = room.info().id;
  const log = event => console.log(JSON.stringify({ scope: 'negus-tasks', roomId, at: new Date().toISOString(), ...event }));
  let kernel;
  let projection = Promise.resolve();
  let closing = false;
  const { coordinationFor, rootTaskOf, isDelegatedOwner, writeOwnerStatus, delegationSource, publishCoordinationIfReady,
    scheduleOwnerFinalization, ensureCoordinatedDelegations, coordinationInstructions } = createGroupCoordination({
    room, modelProviders, getKernel: () => kernel, closing: () => closing, log,
  });
  const projectStates = () => {
    projection = projection.catch(() => {}).then(async () => {
      if (!kernel) return;
      const byAgent = Map.groupBy(kernel.summaries(), task => task.agentId);
      for (const agent of room.listAgents()) {
        const tasks = byAgent.get(agent.id);
        if (!tasks) continue;
        const selected = tasks.find(task => task.state === 'stopping')
          || tasks.find(task => ['running', 'starting', 'recovering', 'needs-reconciliation'].includes(task.state))
          || tasks.find(task => !terminalStates.has(task.state))
          || tasks.reduce((latest, task) => String(task.updatedAt).localeCompare(String(latest.updatedAt)) > 0 ? task : latest);
        const active = !terminalStates.has(selected.state);
        const phase = !active ? selected.state : selected.state === 'stopping' ? 'stopping' : selected.state === 'queued' ? 'queued' : 'working';
        const label = phase === 'queued' ? '排队中' : phase === 'stopping' ? '正在停止' : selected.state === 'needs-reconciliation' ? '等待核对状态'
          : phase === 'completed' ? '已完成' : phase === 'interrupted' ? '已停止' : phase === 'failed' ? '执行失败' : '正在处理任务';
        const detail = selected.error || '';
        if (agent.active !== active || agent.phase !== phase || agent.label !== label || agent.detail !== detail)
          await room.updateAgent(agent.id, { active, phase, label, detail });
      }
    });
    return projection;
  };
  const clientFor = async agent => modelProviders
    ? modelProviders.getClient(modelProviders.resolveRoute({ modelProviderId: agent.modelProviderId || 'current', model: agent.model || '' }))
    : appServerClient;
  const tools = createTaskTools({ runtimeMcp, namespace: 'group-handoff:' + roomId, groupNotices: true,
    identity: sourceId => {
      const source = kernel.get(sourceId);
      const agent = source && room.getAgent(source.agentId);
      if (!agent || source.cancelRequested || terminalStates.has(source.state)) return;
      const project = room.info().projectId;
      return { actor: agent.name, nativeTools: true, ...(source.background && {taskId: source.id}), threadIds: [source.runtime.threadId].filter(Boolean), projects: project ? [project] : [] };
    }, invoke: async (sourceId, input) => {
    const source = kernel.get(sourceId);
    if (!source || terminalStates.has(source.state) || source.cancelRequested) throw Object.assign(Error('来源任务已经结束'), { statusCode: 409 });
    if (source.background) throw Object.assign(Error('后台执行者不能再次派工'), { statusCode: 403 });
    if (input.action === 'list') return { tasks: sourceTaskRows(kernel, input, source, room) };
    if (input.action === 'groupNotice') {
      const owner = rootTaskOf(source);
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      const requestId = typeof input.requestId === 'string' ? input.requestId.trim() : '';
      if (!owner || !isDelegatedOwner(owner)) throw Object.assign(Error('此工具用于群内协作任务'), { statusCode: 409 });
      if (!requestId || requestId.length > 80 || !text || text.length > 240 || !['risk', 'decision', 'blocker'].includes(input.kind)) {
        throw Object.assign(Error('请提交有效的风险、待决策问题或阻塞说明'), { statusCode: 400 });
      }
      const notice = await kernel.recordProgress(owner.id, {
        id: `group-notice:${source.id}:${input.kind}:${requestId}`, text, phase: 'group-notice',
      });
      const message = await writeOwnerStatus(owner, notice.text);
      return { messageId: message?.id, published: Boolean(message) };
    }
    if (input.action === 'followup') {
      const target = kernel.get(input.taskId);
      if (!target?.background || target.source?.roomId !== roomId || target.source?.agentId !== source.agentId || !queue || !execution)
        throw Object.assign(Error('不能继续此后台任务'), { statusCode: 403 });
      const attachments = resolveAttachments(source.attachmentIds || []);
      if (attachments.length !== (source.attachmentIds || []).length) throw Object.assign(Error('续派附件不可用'), { statusCode: 400 });
      return followupTask({ kernel, source, target, input, queue, execution, clientFor, providerForThread,
        actor: { id: source.agentId, name: room.getAgent(source.agentId).name },
        attachments: attachments.map(({ id, name, mimeType, url, size }) => ({ id, name, mimeType, url, size })) });
    }
    if (input.action === 'background') {
      if (!registerSession || !queue || !execution) throw Object.assign(Error('后台任务服务未连接'), { statusCode: 503 });
      const selection = await routeForTask(modelProviders, null, input, kernel.summaries());
      const conversationId = handoffConversationId(source.id, input.requestId);
      const task = await kernel.delegate(sourceId, { requestId: input.requestId, agentId: source.agentId, background: true,
        title: input.title, instructions: input.instructions, conversationId, lane: `${roomId}:${conversationId}:${source.agentId}`,
        publication: { role: 'internal' }, suppressContinuation: true,
        ...selection,
        attachmentIds: source.attachmentIds || [], source: { ...delegationSource(source),
          threadId: source.runtime.threadId } });
      await writeOwnerStatus(source, `正在执行：${input.title}。`);
      return taskStartupReceipt(kernel, task);
    }
    if (input.action !== 'delegate') throw Object.assign(Error('不支持的任务操作'), { statusCode: 400 });
    if (!room.getAgent(input.agentId) || input.agentId === source.agentId) throw Object.assign(Error('交接对象必须是群内其他员工'), { statusCode: 400 });
    const coordination = coordinationFor(source);
    if (coordination && !coordination.assignments.some(assignment => assignment.agentId === input.agentId))
      throw Object.assign(Error('该协作任务只能交给已发布的员工'), { statusCode: 403 });
    const visited = new Set();
    const ancestors = [source.id];
    while (ancestors.length) {
      const id = ancestors.pop();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      const ancestor = kernel.get(id);
      if (ancestor) ancestors.push(ancestor.parentTaskId, ancestor.resultOf);
    }
    if (visited.size >= 24) throw Object.assign(Error('交接链已达到轮次上限'), { statusCode: 409 });
    const selection = await routeForTask(modelProviders, room.getAgent(input.agentId), input, kernel.summaries());
    const delegated = await kernel.delegate(sourceId, { requestId: input.requestId, agentId: input.agentId, title: input.title, instructions: input.instructions,
      conversationId: roomId, lane: `${roomId}:${input.agentId}`, suppressContinuation: true,
      publication: { role: 'internal' },
      ...selection,
      source: delegationSource(source) });
    await writeOwnerStatus(source, `正在执行：${room.getAgent(input.agentId)?.name || input.agentId}负责「${clip(input.title, 80)}」。`);
    if (coordination) await publishCoordinationIfReady(kernel.get(sourceId));
    return taskStartupReceipt(kernel, delegated);
  } });
  const replyToFor = task => {
    const current = kernel.get(task.id) || task;
    const latest = current.inputs?.findLast(input => input.accepted && !input.cancelled && input.messageId
      && input.turnId === current.runtime.turnId);
    const id = latest?.messageId || current.source?.messageId;
    return id ? { id } : null;
  };
  const publishCommentary = async (task, items) => {
    if (task.background) return;
    for (const item of items || []) {
      if (item.type !== 'agentMessage' || item.phase !== 'commentary' || !item.id || !item.text?.trim()) continue;
      await kernel.recordProgress(task.id, { id: item.id, text: item.text, phase: 'commentary', createdAt: new Date().toISOString() });
      const root = rootTaskOf(task);
      if (isDelegatedOwner(root) || task.publication?.role === 'owner-final') continue;
      await room.addMessage({ type: 'agent', authorId: task.agentId, authorName: room.getAgent(task.agentId)?.name,
        agentId: task.agentId, workId: task.id, itemId: item.id, phase: 'commentary',
        text: item.text, preserveText: true, replyTo: replyToFor(task) });
    }
  };
  const beginReply = async task => {
    const work = room.beginAgentWork({ workId: task.id, agentId: task.agentId, startedAt: task.createdAt });
    await room.updateAgent(task.agentId, { active: true, phase: 'working', label: '正在处理任务', detail: '' });
    broadcast({ type: 'group_agent_started', ...work });
  };
  const runtime = createNativeTaskRuntime({ log, modelProviders, installationRoot,
    sourceFor: task => rootTaskOf(task)?.source || task.source,
    projectFor: id => room.info().projectId === id ? projectFor(id) : null,
    resolve: async (task, controls, { recovering }) => {
      let agent = room.getAgent(task.agentId);
      if (!agent) throw Error('执行员工已不在当前群聊');
      const taskRoute = task.modelProviderId
        ? { modelProviderId: task.modelProviderId, model: task.model,
          reasoningEffort: task.reasoningEffort || task.runtime.reasoningEffort || agent.reasoningEffort || '' }
        : task.runtime.modelProviderId
          ? { modelProviderId: task.runtime.modelProviderId, model: task.runtime.model || agent.model, reasoningEffort: task.runtime.reasoningEffort || '' }
          : null;
      if (task.conversationId === roomId && agent.threadId
        && (agent.pendingModelSettings || (taskRoute && taskRoute.modelProviderId !== agent.modelProviderId))) {
        const requested = taskRoute || agent.pendingModelSettings;
        if (!recovering) modelProviders?.assertChannelAvailable?.(requested.modelProviderId);
        agent = await migrateGroupAgentThread({
          agent: { ...agent, pendingModelSettings: {
            modelProviderId: requested.modelProviderId,
            model: requested.model,
            reasoningEffort: requested.reasoningEffort || agent.reasoningEffort || '',
            modelSelectionSource: 'default',
          } },
          room, modelProviders, clientFor, transferThread,
        });
        if (taskRoute && (agent.modelProviderId !== taskRoute.modelProviderId || agent.model !== taskRoute.model)) {
          throw Error(`群聊员工会话无法切换到任务渠道 ${taskRoute.modelProviderId} / ${taskRoute.model}`);
        }
      }
      if (taskRoute) agent = { ...agent, ...taskRoute };
      else if (task.conversationId !== roomId) agent = { ...agent, ...(await backgroundTaskRoute(modelProviders)) };
      if (task.background || task.reasoningEffort || task.runtime.reasoningEffort)
        agent = { ...agent, reasoningEffort: task.reasoningEffort || task.runtime.reasoningEffort || agent.reasoningEffort };
      const modelProviderId = task.runtime.modelProviderId || agent.modelProviderId || 'current';
      if (!recovering) modelProviders?.assertChannelAvailable?.(modelProviderId);
      const modelExecution = { modelProviderId, model: agent.model, ...modelProviders?.channelAvailability?.(modelProviderId) };
      const client = await clientFor({ ...agent, modelProviderId });
      const independent = task.conversationId !== roomId;
      let threadId = task.runtime.threadId || task.resumeThreadId || (recovering || independent ? '' : agent.threadId);
      const taskInstructions = conversationPrompt(task.background ? workerInstructions : agent.instructions, task.background ? '' : groupGuidance(agent, room));
      const options = taskThreadOptions(executionPolicy, taskInstructions, task.background ? { ...backgroundToolConfig, ...tools.config(task.id) } : tools.config(task.id), agent.model);
      const registerBackground = () => registerTaskThread({ task, threadId, actor: agent, modelProviderId, cwd: projectRoot,
        providerForThread, registerSession, bindings, bindingScope: { targetProjectId: room.info().projectId, executionRoot: projectRoot } });
      if (recovering) {
        if (threadId && independent) await registerBackground();
        return { client, threadId, modelExecution, onHistory: async turn => {
          await publishCommentary(task, turn.items);
          if (turn.status === 'completed') await ensureCoordinatedDelegations(task);
        } };
      }
      if (controls.signal.aborted) return { client, threadId: threadId || 'cancelled-before-start', input: [] };
      if (threadId) {
        try {
          if (independent) await registerBackground();
          if (!task.background) {
            const previous = await client.request('thread/read', { threadId, includeTurns: true });
            if (previous.thread?.status?.type === 'active' || previous.thread?.turns?.some(turn => !terminalStates.has(turn.status)))
              throw Object.assign(Error('员工会话仍有其他执行，等待核对状态'), { ambiguous: true });
            // A loaded native thread ignores resume MCP overrides. Revoke the old
            // process before installing this task's capability (FEAT-002).
            await client.request('thread/unsubscribe', { threadId });
          }
          await resumeConversationThread(client, { threadId, ...options });
        }
        catch (error) { if (!/thread(?:\s+id)?\s+not\s+found/iu.test(error.message)) throw error; threadId = ''; }
      }
      if (!threadId) {
        const value = await startConversationThread(client, { ...options, cwd: employeeWorkRoots[agent.id] || projectRoot, ephemeral: false, serviceName: 'negus' });
        threadId = value.thread.id;
        await controls.checkpoint({ threadId, modelProviderId, model: agent.model, reasoningEffort: agent.reasoningEffort || '', ...(independent ? { registrationPending: true } : {}) });
        if (independent) {
          try { await registerBackground(); } catch (error) { throw Object.assign(error, { ambiguous: true }); }
          await kernel.recordInput(task.id, { requestId: 'initial', submissionId: task.id, text: task.instructions, actor: task.source.actor });
        }
        else await room.updateAgent(agent.id, {
          threadId,
          ...(taskRoute ? { modelProviderId, model: agent.model || '', reasoningEffort: agent.reasoningEffort || '', modelSelectionSource: 'default' } : {}),
        });
        await client.request('thread/name/set', { threadId, name: independent ? task.title : `${agent.name} · ${room.info().name}` });
      }
      const snapshot = await client.request('thread/read', { threadId, includeTurns: true });
      await controls.checkpoint({ threadId, modelProviderId, model: agent.model, reasoningEffort: agent.reasoningEffort || '' });
      const turns = snapshot.thread?.turns || [];
      if (turns.some(turn => !terminalStates.has(turn.status))) throw Object.assign(Error('员工会话仍有其他执行，等待核对状态'), { ambiguous: true });
      const context = room.getAgentContext(agent.id, { assignmentId: task.source?.messageId || '' });
      const discussion = buildDiscussionPrompt({ agent, agents: room.listAgents(), ...context, assignment: context.assignment,
        targetProjectRoot: projectRoot, mentionHandoff: false }).split('\n').filter(line => !line.startsWith('这条消息已经点了')).join('\n');
      const prompt = task.background ? task.instructions : task.kind === 'delegation' || task.kind === 'continuation' ? `${discussion}\n\n当前交接要求：\n${task.instructions}` : discussion;
      const sources = [...context.messages, context.quotedMessage].filter(Boolean);
      const attachments = [...new Map([
        ...resolveAttachments([...new Set([...(task.attachmentIds || []), ...sources.flatMap(message => message.attachments?.map(file => file.id) || [])])]),
        ...resolveArtifacts([...new Set(sources.flatMap(message => message.artifactIds || []))]),
      ].map(file => [file.id, file])).values()];
      const input = await inputFromAttachments(prompt, attachments);
      return { client, threadId, input, modelExecution, previousTurnIds: turns.map(turn => turn.id),
        onHistory: async turn => {
          await publishCommentary(task, turn.items);
          if (turn.status === 'completed') await ensureCoordinatedDelegations(task);
        },
        onStarted: async () => {
          if (!independent) {
            await onContextDelivered({ agentId: agent.id, threadId, messages: context.messages, quotedMessage: context.quotedMessage });
            await room.advanceAgentContext(agent.id, context.throughSequence);
          }
        },
        turnOptions: { cwd: projectRoot, ...turnExecutionPolicy, developerInstructions: taskInstructions, additionalContext: employeeContext(coordinationInstructions(task)), ...(task.background ? { clientUserMessageId: task.id } : {}), ...(agent.reasoningEffort ? { effort: agent.reasoningEffort } : {}) } };
    },
    onEvent: async (task, event) => {
      const { method, params } = event;
      if (task.background) return;
      if (terminalStates.has(kernel?.get(task.id)?.state)) return;
      const waiting = waitingPhaseFor(method);
      if (waiting) {
        const root = rootTaskOf(task);
        if (isDelegatedOwner(root) || task.publication?.role === 'owner-final') {
          const detail = waiting === 'waitingOnUserInput' ? '需要您补充信息后才能继续。' : '正在等待您确认风险操作。';
          await writeOwnerStatus(root || task, `${room.getAgent(task.agentId)?.name || task.agentId}${detail}`, { important: true });
        }
        return;
      }
      if (method === 'turn/started') {
        await beginReply(task);
        const root = rootTaskOf(task);
        if (isDelegatedOwner(root) || task.publication?.role === 'owner-final')
          await writeOwnerStatus(root || task, `${room.getAgent(task.agentId)?.name || task.agentId}已开始执行${task.publication?.role === 'owner-final' ? '最终核对' : `「${clip(task.title, 80)}」`}。`);
      }
      if (method === 'item/completed') await publishCommentary(task, [params.item].filter(Boolean));
      if (method === 'turn/completed') {
        await publishCommentary(task, params.turn?.items);
        if (params.turn?.status === 'completed') await ensureCoordinatedDelegations(task);
      }
    },
  });
  kernel = await createTaskKernel({ stateFile: path.join(stateRoot, 'tasks.json'), runtime, log,
    broadcast: event => {
      broadcast(event);
      void projectStates();
      if (event.event === 'task_result_delivered') void scheduleOwnerFinalization(event.taskId)
        .catch(error => log({ event: 'owner_finalization_failed', taskId: event.taskId, error: error.message }));
    },
    validate: input => {
      const lane = input.conversationId === roomId ? `${roomId}:${input.agentId}` : `${roomId}:${input.conversationId}:${input.agentId}`;
      if (!room.getAgent(input.agentId) || (input.conversationId !== roomId && (!input.conversationId.startsWith('handoff-') || input.source?.roomId !== roomId)) || input.lane !== lane) throw Object.assign(Error('交接员工或对话不属于当前群聊'), { statusCode: 400 });
    },
    deliver: async ({ id, task }) => {
      const agent = room.getAgent(task.agentId);
      const succeeded = task.state === 'completed' && task.result;
      const failureText = `${agent?.name || '员工'}${task.state === 'interrupted' ? '的任务已停止。' : '未能完成回复。'}${task.error || ''}`;
      const root = rootTaskOf(task);
      const finalDelivery = task.publication?.role === 'owner-final';
      const delegatedOwner = isDelegatedOwner(task);
      const internal = task.background || task.parentTaskId || task.resultOf
        || task.publication?.role === 'internal';
      let message = null;
      if (finalDelivery && kernel.hasChildren(task.id)) {
        await writeOwnerStatus(root, '负责人发现仍需继续核验，正在完成后续检查。');
      } else if (finalDelivery) {
        message = await writeOwnerStatus(root, succeeded ? task.result : failureText,
          { failure: task.state !== 'completed', important: true });
      } else if (internal) {
        if (task.state !== 'completed' && root) {
          await writeOwnerStatus(root, `${agent?.name || task.agentId}${task.state === 'interrupted' ? '已停止' : '执行失败'}：${task.error || '没有返回可用结果'}`, { failure: true });
        }
      } else if (delegatedOwner) {
        await writeOwnerStatus(task, succeeded
          ? '主流程已结束，正在核对子任务和复验结果。'
          : failureText, { failure: task.state !== 'completed' });
      } else if (!task.background) {
        message = await room.addMessage({ type: succeeded ? 'agent' : 'system',
          authorId: succeeded ? task.agentId : 'system', authorName: succeeded ? agent?.name : '系统',
          agentId: task.agentId, workId: task.id, replyTo: replyToFor(task),
          text: task.result || failureText, failure: task.state === 'failed' });
      }
      room.finishAgentWork(task.id);
      await projectStates();
      tools.release(task.id);
      return { ...(message ? { messageId: message.id } : {}), parentTaskId: task.parentTaskId || null, published: Boolean(message) };
    },
  });
  await projectStates();
  const inbox = await createDiscussionIntake({
    stateRoot, room, kernel, modelProviders, selectGroupAgent, clientFor, log, installationRoot,
    resolveAttachments,
  });
  const service = {
    receive: async input => {
      if (changingMembers()) throw Object.assign(Error('群成员正在变更，请稍后重试'), { statusCode: 409 });
      return inbox.accept(`${input.message.authorId}:${input.requestId}`, input);
    },
    taskById: kernel.get, tasks: kernel.list, summaries: kernel.summaries, tasksForThread: kernel.tasksForThread, deliveries: kernel.deliveries, cancelTask: kernel.cancel,
    reconcileTask: kernel.reconcile, retryDelivery: kernel.retryDelivery,
    onProtocolMessage: async event => {
      if (!['turn/started', 'item/started', 'item/completed', 'turn/completed'].includes(event.method)) return;
      const threadId = event.params?.threadId;
      const turnId = event.params?.turn?.id || event.params?.turnId;
      if (!threadId || !turnId) return;
      const target = kernel.tasksForThread(threadId).find(task => task.background && task.kind !== 'followup');
      if (!target || target.cancelRequested) return;
      let items = [...(event.params?.turn?.items || []), event.params?.item].filter(Boolean);
      if (!items.some(item => item.type === 'userMessage')) {
        const client = await clientFor({ modelProviderId: target.runtime.modelProviderId, model: '' });
        const history = await client.request('thread/read', { threadId, includeTurns: true });
        items = history.thread?.turns?.find(item => item.id === turnId)?.items || [];
      }
      const matched = (target.inputs || []).find(input => input.requestId !== 'initial' && containsSubmittedInput(items, input.submissionId));
      if (!matched || matched.cancelled) return;
      if (target.runtime.turnId === turnId) { await kernel.linkInput(target.id, matched.requestId, turnId); return; }
      const source = kernel.get(matched.sourceTaskId);
      if (!source || source.cancelRequested || source.agentId !== target.source.agentId) return;
      await kernel.enqueue({ kind: 'followup', requestKey: `followup:${threadId}:${turnId}`, submissionId: matched.submissionId, background: true,
        conversationId: target.conversationId, lane: target.lane, agentId: target.agentId,
        modelProviderId: target.modelProviderId, model: target.model, reasoningEffort: target.reasoningEffort,
        taskRouting: target.taskRouting, source: target.source,
        parentTaskId: source.id, replyTo: { conversationId: roomId, lane: `${roomId}:${source.agentId}`, agentId: source.agentId,
          source: source.source, resumeThreadId: source.runtime.threadId }, title: target.title, instructions: '',
        runtime: { threadId, turnId, modelProviderId: target.runtime.modelProviderId, model: target.runtime.model, reasoningEffort: target.runtime.reasoningEffort } });
    },
    hasPendingWork: () => kernel.hasPendingWork() || inbox.hasPendingWork(),
    updateAgentSettings: async (agentId, settings) => {
      const agent = room.getAgent(agentId);
      if (!agent) throw Object.assign(Error('员工不存在'), { statusCode: 404 });
      if (agent.threadId && settings.modelProviderId !== agent.modelProviderId) throw Object.assign(Error('现有员工会话暂不支持跨供应商切换'), { statusCode: 409 });
      modelProviders?.resolveRoute(settings);
      return room.updateAgent(agentId, { ...settings, modelSelectionSource: 'explicit' });
    },
    interruptDiscussion: async () => {
      const all = kernel.list();
      const tasks = all.filter(task => !terminalStates.has(task.state));
      let unresolved = 0;
      if (queue?.list && queue.remove) {
        for (const task of all.filter(item => item.background && item.kind !== 'followup' && item.runtime.threadId)) {
          for (const input of task.inputs || []) {
            if (input.requestId === 'initial') continue;
            const pending = queue.list(task.runtime.threadId).find(item => item.submissionId === input.submissionId);
            if (!pending) continue;
            try { if (pending.state === 'dispatching') {
              const client = await clientFor({ modelProviderId: task.runtime.modelProviderId, model: '' });
              const history = await client.request('thread/read', { threadId: task.runtime.threadId, includeTurns: true });
              const active = history.thread?.turns?.find(turn => !terminalStates.has(turn.status) && containsSubmittedInput(turn.items, input.submissionId));
              if (!active?.id) { unresolved++; continue; }
              await interruptTurn(client, task.runtime.threadId, active.id);
            } else await queue.remove(task.runtime.threadId, pending.id);
            await kernel.cancelInput(task.id, input.requestId);
            } catch { unresolved++; }
          }
        }
      }
      await Promise.all(tasks.map(task => kernel.cancel(task.id, { suppressContinuation: true })));
      return { status: 'interrupting', interruptedAgentIds: tasks.map(task => task.agentId), cancelledDiscussionCount: tasks.length, unresolvedCount: unresolved };
    },
    close: async () => { closing = true; await stopRecovery(); await inbox.close(); await kernel.close(); await projection; await tools.close(); },
  };
  const stopRecovery = startFollowupRecovery({ kernel, queue, clientFor, room, log, onMessage: service.onProtocolMessage });
  agentTasks?.registerTaskProvider?.(roomId, service);
  return service;
}
