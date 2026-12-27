import { generatedFilesFromText } from '../conversations/content-blocks.mjs';
import { listSourceTasks } from '../tasks/task-routes.mjs';
import { createGroupCoordination, publicTaskFailure } from './coordination.mjs';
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
  changingMembers = () => false, runtimeMcp, latency, media,
  appServerClient, broadcast = () => {}, resolveAttachments = () => [], resolveArtifacts = () => [], onContextDelivered = async () => {}, bindings, agentTasks, queue, execution, registerSession, providerForThread = async () => null, transferThread, selectGroupAgent = null, employeeProfiles = () => room.listAgents() }) {
  const roomId = room.info().id;
  const employeeFor = id => room.getAgent(id) || employeeProfiles().find(row => row.id === id);
  const log = event => console.log(JSON.stringify({ scope: 'negus-tasks', roomId, at: new Date().toISOString(), ...event }));
  let kernel;
  let projection = Promise.resolve();
  let closing = false;
  const { rootTaskOf, isDelegatedOwner, writeOwnerStatus, delegationSource, publishWorkStatus,
    scheduleOwnerFinalization, ensureCoordinatedDelegations, coordinationInstructions } = createGroupCoordination({
    room, modelProviders, getKernel: () => kernel, closing: () => closing, log,
  });
  const sourceForHandoff = task => ({ ...delegationSource(task), threadId: task.runtime.threadId,
    actor: { id: task.agentId, name: employeeFor(task.agentId).name } });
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
        const phase = !active ? selected.state : selected.state === 'stopping' ? 'stopping'
          : ['queued', 'starting'].includes(selected.state) ? 'queued' : 'working';
        const label = phase === 'queued' ? '排队中' : phase === 'stopping' ? '正在停止' : ['recovering', 'needs-reconciliation'].includes(selected.state) ? '等待核对状态'
          : phase === 'completed' ? '已完成' : phase === 'interrupted' ? '已停止' : phase === 'failed' ? '执行失败' : '正在处理任务';
        const detail = phase === 'failed' ? '请查看任务详情，处理后重试。' : '';
        if (agent.active !== active || agent.phase !== phase || agent.label !== label || agent.detail !== detail)
          await room.updateAgent(agent.id, { active, phase, label, detail });
      }
    });
    return projection;
  };
  const clientFor = ({ modelProviderId }) => modelProviders ? modelProviders.getClient({ modelProviderId: modelProviderId || 'current' }) : appServerClient;
  const tools = createTaskTools({ runtimeMcp, namespace: 'group-handoff:' + roomId,
    identity: sourceId => {
      const source = kernel.get(sourceId);
      const agent = source && employeeFor(source.agentId);
      if (!agent || source.cancelRequested || terminalStates.has(source.state)) return;
      return { actor: agent.name, nativeTools: true, taskId: source.id, threadIds: [source.runtime.threadId].filter(Boolean) };
    }, invoke: invokeHandoff });
  async function invokeHandoff(sourceId, input) {
    const source = kernel.get(sourceId);
    if (!source || terminalStates.has(source.state) || source.cancelRequested) throw Object.assign(Error('来源任务已经结束'), { statusCode: 409 });
    if (input.action === 'list') return listSourceTasks(kernel, input, source, employeeProfiles, agentTasks?.taskTarget, room);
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
      const local = kernel.get(input.taskId);
      const { task: target, ledger } = local ? { task: local, ledger: kernel } : agentTasks?.taskTarget?.(input.taskId) || {};
      if (!queue || !execution) throw Object.assign(Error('后台任务服务未连接'), { statusCode: 503 });
      const attachments = resolveAttachments(source.attachmentIds || []);
      if (attachments.length !== (source.attachmentIds || []).length) throw Object.assign(Error('续派附件不可用'), { statusCode: 400 });
      return followupTask({ kernel: ledger, source, target, input, queue, execution, clientFor, providerForThread,
        actor: { id: source.agentId, name: employeeFor(source.agentId).name },
        sourceOrigin: sourceForHandoff(source),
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
        attachmentIds: source.attachmentIds || [], source: sourceForHandoff(source) });
      return taskStartupReceipt(kernel, task);
    }
    if (input.action !== 'delegate') throw Object.assign(Error('不支持的任务操作'), { statusCode: 400 });
    const employee = employeeFor(input.agentId);
    if (!employee || input.agentId === source.agentId) throw Object.assign(Error('请选择其他在册员工'), { statusCode: 400 });
    const selection = await routeForTask(modelProviders, employee, input, kernel.summaries());
    const independent = !room.getAgent(input.agentId);
    const conversationId = independent ? handoffConversationId(source.id, input.requestId) : roomId;
    const delegated = await kernel.delegate(sourceId, { requestId: input.requestId, agentId: input.agentId, title: input.title, instructions: input.instructions,
      conversationId, lane: independent ? `${roomId}:${conversationId}:${input.agentId}` : `${roomId}:${input.agentId}`,
      background: independent, suppressContinuation: true,
      publication: { role: 'internal' },
      ...selection,
      source: sourceForHandoff(source) });
    return taskStartupReceipt(kernel, delegated);
  }
  const acceptedGroupInputs = task => (task.inputs || []).filter(input =>
    input.accepted && !input.cancelled && input.messageId && input.turnId === task.runtime.turnId);
  const replyToFor = task => {
    const current = kernel.get(task.id) || task;
    const id = acceptedGroupInputs(current).at(-1)?.messageId || current.source?.messageId;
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
  const runtime = createNativeTaskRuntime({ log, modelProviders, latency, installationRoot,
    sourceFor: task => rootTaskOf(task)?.source || task.source,
    projectFor: id => room.info().projectId === id ? projectFor(id) : null,
    resolve: async (task, controls, { recovering }) => {
      let agent = employeeFor(task.agentId);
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
      const client = await clientFor({ modelProviderId });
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
      const context = independent ? { messages: [] } : room.getAgentContext(agent.id, { assignmentId: task.source?.messageId || '' });
      const discussion = buildDiscussionPrompt({ agent, agents: room.listAgents(), ...context, roomInfo: room.info(),
        targetProjectRoot: projectRoot, mentionHandoff: false });
      const prompt = task.background ? task.instructions : task.kind === 'delegation' || task.kind === 'continuation' ? `${discussion}\n\n当前交接要求：\n${task.instructions}` : discussion;
      const sources = [...context.messages, context.quotedMessage].filter(message => message && !message.contextExcerpt);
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
            // A native start may still end in a failed turn. Keep the proposed
            // boundary with this task until its result reaches the room.
            await controls.checkpoint({ groupContextThrough: context.throughSequence });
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
          await writeOwnerStatus(root || task, `${room.getAgent(task.agentId)?.name || task.agentId}${detail}`);
        }
        return;
      }
      if (method === 'turn/started') await beginReply(task);
      if (method === 'item/completed') await publishCommentary(task, [params.item].filter(Boolean));
      if (method === 'turn/completed') {
        await publishCommentary(task, params.turn?.items);
        if (params.turn?.status === 'completed') await ensureCoordinatedDelegations(task);
      }
    },
  });
  kernel = await createTaskKernel({ deferStart: true, stateFile: path.join(stateRoot, 'tasks.json'), runtime, log,
    onDeliveryState: (task, stage) => latency?.turn(task.runtime.threadId,task.runtime.turnId,stage),
    broadcast: event => {
      broadcast(event);
      void projectStates();
      if (['task_accepted', 'task_started', 'task_resumed', 'task_terminal', 'task_stop_requested', 'task_reconciliation_required'].includes(event.event))
        void publishWorkStatus(event.taskId).catch(error =>
          log({ event: 'group_status_failed', taskId: event.taskId, error: error.message }));
      if (event.event === 'task_result_delivered') void scheduleOwnerFinalization(event.taskId)
        .catch(error => log({ event: 'owner_finalization_failed', taskId: event.taskId, error: error.message }));
    },
    validate: input => {
      const lane = input.conversationId === roomId ? `${roomId}:${input.agentId}` : `${roomId}:${input.conversationId}:${input.agentId}`;
      if (!employeeFor(input.agentId) || (input.conversationId !== roomId && (!input.conversationId.startsWith('handoff-') || input.source?.roomId !== roomId)) || input.lane !== lane) throw Object.assign(Error('交接员工或对话不属于当前群聊'), { statusCode: 400 });
    },
    deliver: async ({ id, task }) => {
      const agent = room.getAgent(task.agentId);
      const succeeded = task.state === 'completed' && task.result;
      const failureText = (agent?.name || '员工') + publicTaskFailure(task);
      const root = rootTaskOf(task);
      const delivery = () => {
        if (!succeeded) return { text: failureText };
        if (!media || !/::file\{path=.*\.html?["']\}/i.test(task.result)) return { text: task.result };
        const { text, files } = generatedFilesFromText(task.result, media.register, task.runtime?.turnId || task.id);
        return files.length ? { text, attachments: files } : { text: task.result };
      };
      const finalDelivery = task.publication?.role === 'owner-final';
      const delegatedOwner = isDelegatedOwner(task);
      const internal = task.background || task.parentTaskId || task.resultOf
        || task.publication?.role === 'internal';
      let message = null;
      if (finalDelivery && kernel.hasChildren(task.id)) {
        await writeOwnerStatus(root, '负责人发现仍需继续核验，正在完成后续检查。');
      } else if (finalDelivery) {
        const { text, attachments } = delivery();
        message = await writeOwnerStatus(root, text, { attachments, failure: task.state !== 'completed' });
      } else if (delegatedOwner && task.state !== 'completed') {
        await writeOwnerStatus(task, failureText, { failure: true });
      } else if (!delegatedOwner && !internal) {
        message = await room.addMessage({ type: succeeded ? 'agent' : 'system',
          authorId: succeeded ? task.agentId : 'system', authorName: succeeded ? agent?.name : '系统',
          agentId: task.agentId, workId: task.id, replyTo: replyToFor(task),
          ...delivery(), failure: task.state === 'failed' });
      }
      if (task.state === 'completed' && task.conversationId === roomId && Number.isSafeInteger(task.runtime.groupContextThrough)
        && agent?.threadId === task.runtime.threadId) {
        const ids = acceptedGroupInputs(kernel.get(task.id) || task).map(input => input.messageId);
        await room.advanceAgentContext(task.agentId, task.runtime.groupContextThrough, ids);
      }
      room.finishAgentWork(task.id);
      await projectStates();
      tools.release(task.id);
      return { ...(message ? { messageId: message.id } : {}), parentTaskId: task.parentTaskId || null, published: Boolean(message) };
    },
  });
  await kernel.start();
  await projectStates();
  const inbox = await createDiscussionIntake({
    stateRoot, room, kernel, modelProviders, selectGroupAgent, clientFor, log, installationRoot,
    resolveAttachments, htmlDelivery: media?.htmlDelivery,
  });
  const service = {
    receive: async input => {
      if (changingMembers()) throw Object.assign(Error('群成员正在变更，请稍后重试'), { statusCode: 409 });
      return inbox.accept(`${input.message.authorId}:${input.requestId}`, input);
    },
    invokeHandoff, taskRoom: room,
    recordInput: kernel.recordInput, acceptInput: kernel.acceptInput,
    taskById: kernel.get, tasks: kernel.list, summaries: kernel.summaries, tasksForThread: kernel.tasksForThread, deliveries: kernel.deliveries, cancelTask: kernel.cancel,
    reconcileTask: kernel.reconcile, retryDelivery: kernel.retryDelivery,
    onProtocolMessage: async event => {
      if (!['turn/started', 'item/started', 'item/completed', 'turn/completed'].includes(event.method)) return;
      const threadId = event.params?.threadId;
      const turnId = event.params?.turn?.id || event.params?.turnId;
      if (!threadId || !turnId) return;
      const target = kernel.tasksForThread(threadId).find(task => task.kind !== 'followup'
        && task.inputs?.some(input => input.requestId !== 'initial' && input.sourceTaskId));
      if (!target || target.cancelRequested) return;
      let items = [...(event.params?.turn?.items || []), event.params?.item].filter(Boolean);
      if (!items.some(item => item.type === 'userMessage')) {
        const client = await clientFor({ modelProviderId: target.runtime.modelProviderId });
        const history = await client.request('thread/read', { threadId, includeTurns: true });
        items = history.thread?.turns?.find(item => item.id === turnId)?.items || [];
      }
      const matched = (target.inputs || []).find(input => input.requestId !== 'initial' && containsSubmittedInput(items, input.submissionId));
      if (!matched || matched.cancelled) return;
      if (target.runtime.turnId === turnId) { await kernel.linkInput(target.id, matched.requestId, turnId); return; }
      const source = kernel.get(matched.sourceTaskId) || agentTasks?.taskTarget?.(matched.sourceTaskId)?.task;
      if (source?.cancelRequested || (!source && !matched.source)) return;
      await kernel.enqueue({ kind: 'followup', requestKey: `followup:${threadId}:${turnId}`, submissionId: matched.submissionId, background: true,
        conversationId: target.conversationId, lane: target.lane, agentId: target.agentId,
        modelProviderId: target.modelProviderId, model: target.model, reasoningEffort: target.reasoningEffort,
        taskRouting: target.taskRouting, source: target.source,
        parentTaskId: matched.sourceTaskId, replyTo: { conversationId: source?.conversationId || roomId, lane: source?.lane || target.lane, agentId: source?.agentId,
          source: matched.source || source?.source, resumeThreadId: source?.runtime.threadId || matched.source?.threadId }, title: target.title, instructions: '',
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
              const client = await clientFor({ modelProviderId: task.runtime.modelProviderId });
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
