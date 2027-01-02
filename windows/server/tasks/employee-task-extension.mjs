import { reportSender } from '../execution/message-sender.mjs';
import { listSourceTasks } from './task-routes.mjs';
import { prepareAssistantTask, assistantTaskOperations, deliverAssistantResult } from './assistant-work.mjs';
import { actorName } from '../external-assistant/access.mjs';
import { createEmployeeTaskAccess } from './employee-task-access.mjs';
import { createResultDelivery } from './task-delivery.mjs';
import { backgroundChecks, checkWindow } from '../status-panel/task-check.mjs';
import { handoffConversationId, bindTaskThread, registerTaskThread, taskThreadOptions, taskConversationOptions } from "./task-thread.mjs";
import { startConversationThread, resumeConversationThread } from "../execution/protocol.mjs";
import { containsSubmittedInput, protocolUserSubmission } from "../conversations/message-identity.mjs";
import { taskModelSettings, taskStartupReceipt } from "./task-startup.mjs";
import { backgroundTaskRoute, routeForTask } from './model-policy.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createTaskKernel, terminalStates } from './task-kernel.mjs';
import { createNativeTaskRuntime } from './native-task-runtime.mjs';
import { createTaskTools, employeeProgress } from './task-tools.mjs';
import { conversationPrompt, workerInstructions as backgroundInstructions } from '../conversations/conversation-prompt.mjs';
import { allowProjectMcp, backgroundToolConfig, executionPolicy, turnExecutionPolicy } from '../execution/execution-policy.mjs';
import { unloadIdleThread } from '../conversations/native-resume.mjs';
import { followupTask } from './task-followup.mjs';
import { createTaskAttribution } from './task-attribution.mjs';

// Adapts the same kernel to employee conversations and existing task conversations.
export async function extendEmployeeTasks(original, { stateRoot, projectRoot, projectIdentity, museMessages, registry, modelProviders, appServerClient,
  releaseDirectory, bindings, execution, queue, latency, conversations, registerSession, runtimeMcp, providerForThread = async () => null, broadcast = () => {} }) {
  let kernel;
  let closing = false;
  const taskProviders = new Map();
  const providerTasks = threadId => [...taskProviders.values()].flatMap(provider => {
    if (threadId === undefined) return provider.summaries?.() ?? provider.tasks();
    return provider.tasksForThread?.(threadId) ?? provider.tasks().filter(task => task.runtime?.threadId === threadId);
  });
  const taskTarget = id => {
    const local = kernel.get(id);
    if (local) return { task: local, ledger: kernel };
    for (const ledger of taskProviders.values()) {
      const task = ledger.taskById?.(id);
      if (task) return { task, ledger };
    }
    return {};
  };
  const handoffOperations = taskId => ({
    handoff: input => (taskTarget(taskId).ledger?.invokeHandoff || invokeHandoff)(taskId, input),
  });
  const log = event => console.log(JSON.stringify({ scope: 'negus-tasks', channel: 'employee', at: new Date().toISOString(), ...event }));
  const clientFor = ({ modelProviderId }) => modelProviders ? modelProviders.getClient({ modelProviderId: modelProviderId || 'current' }) : appServerClient;
  // Keep public IDs in task state and the queue. Only the provider sees native IDs.
  const sourceClient = async (threadId, employee, fallbackProvider) => {
    const main = employee?.mainThreadId === threadId;
    const segment = !main && await conversations?.recordedSegment?.(threadId);
    const nativeId = (main ? employee.runtimeThreadIds?.at(-1) : segment?.threadId) || threadId;
    const client = await clientFor(main ? employee : { modelProviderId: segment?.providerId
      || await providerForThread(threadId) || fallbackProvider || employee?.modelProviderId });
    if (nativeId === threadId) return client;
    return {
      request: (method, params, options) => client.request(method, { ...params, threadId: nativeId }, options),
      subscribe: callback => client.subscribe(event => callback(event?.params?.threadId === nativeId
        ? { ...event, params: { ...event.params, threadId } } : event)),
      subscribeHealth: callback => client.subscribeHealth?.(callback),
    };
  };
  const ordinaryScope = threadId => `ordinary:${threadId}`;
  const handoffSource = source => {
    if (source.kind === 'external' && source.source?.kind === 'conversation') return source.source;
    const { threadId, modelProviderId, model } = source.runtime;
    const actor = source.agentId ? { id: source.agentId, name: registry.require(source.agentId).name }
      : sourceActor(modelProviderId, model, threadId);
    if (!source.agentId) return { kind: 'conversation', threadId,
      cwd: source.source?.cwd || projectIdentity.get(source.source?.projectId)?.root,
      providerId: modelProviderId || source.modelProviderId || source.source?.providerId, actor };
    return { threadId, agentId: source.agentId, conversationId: source.conversationId, actor };
  };
  const instructions = (employee, task) => conversationPrompt(employee.instructions, task?.background ? backgroundInstructions
    : task?.kind === 'delegation' ? `你是任务 ${task.id} 的受派执行人，已接单。直接在本单执行；要求本人完成或禁止转派时，不另建任务、不转给同事。完成后直接在本单回复，结果由系统回传。` : '');
  const checks = new Map();
  const { sourceActor, projectAt, employeeProject, backgroundGrant } = createEmployeeTaskAccess({ projectRoot, projectIdentity, modelProviders });
  const backgroundMcp = (task, employee, modelExecution, panelTask, reportProgress) => {
    const external = task.source?.kind === 'assistant';
    const config = runtimeMcp?.config('background:' + task.id, () => {
      const current = kernel.get(task.id);
      if (!current || terminalStates.has(current.state) || (external && current.source?.kind !== 'assistant')) return;
      return backgroundGrant(current, employee, modelExecution);
    }, { ...handoffOperations(task.id), ...(panelTask ? {
      reportProgress: async ({ requestId, text }) => {
        const monitor = checks.get(task.id);
        if (!monitor) throw Object.assign(Error('后台任务当前不在运行'), { statusCode: 409 });
        await monitor.progress(requestId, text);
        return { reported: true };
      },
    } : reportProgress ? { reportProgress } : {}) });
    return external ? allowProjectMcp(config) : config;
  };
  const backgroundConversationMcp = (thread, task, employee) =>
    runtimeMcp?.config('background-conversation:' + thread.id, () => {
      const current = kernel.get(task.id) || providerTasks(thread.id).find(row => row.id === task.id);
      if (current?.runtime.threadId !== thread.id) return;
      return backgroundGrant(current, employee);
    }, handoffOperations(task.id));
  // The lease follows a native session. Execution, queues and model selection use the public ID.
  const ordinarySource = scope => {
    const native = scope.slice('ordinary:'.length);
    return conversations?.publicThreadIdForNative ? conversations.publicThreadIdForNative(native) : native;
  };
  const tools = createTaskTools({ runtimeMcp, namespace: 'employee-handoff', identity: async scope => {
    if (scope.startsWith('ordinary:')) {
      const threadId = ordinarySource(scope);
      if (!threadId) return;
      const provider = await providerForThread(threadId);
      const info = provider && await conversations?.getSessionResumeInfo?.(threadId, { readOnly: true }).catch(() => null);
      const project = projectAt(info?.cwd);
      return { actor: sourceActor(provider, info?.model).name, ...(project && { dotOrigin: threadId }), nativeTools: true, pluginActor: 'negus-assistant', threadIds: [threadId] };
    }
    const task = kernel?.get(scope);
    const binding = scope.startsWith('conversation:') && bindings.findByRuntimeSession('codex', scope.slice('conversation:'.length));
    const employeeId = scope.startsWith('employee:') ? scope.slice('employee:'.length) : binding?.agentId || task?.agentId;
    if (!employeeId) return;
    const employee = registry.require(employeeId);
    return { actor: employee.name, ...(!binding && !task && employee.mainThreadId && { dotOrigin: employee.mainThreadId, dotAgent: employee.id }), pluginActor: employee.id, threadIds: [binding?.conversationId, binding?.runtimeSessionId || task?.runtime?.threadId || employee.mainThreadId].filter(Boolean), nativeTools: task?.source?.kind !== 'assistant' };
  }, invoke: (scope, input) => invokeHandoff(scope, input) });
  async function invokeHandoff(scope, input) {
    if (kernel.releaseHold() && input.action !== 'list') throw Object.assign(Error('发布期间暂停派发'), { statusCode: 503 });
    if (input.action === 'groupNotice') throw Object.assign(Error('请指定正在协作的群任务编号'), { statusCode: 409 });
    const employeeScope = scope.startsWith('employee:');
    const ordinary = scope.startsWith('ordinary:');
    // Reading a fresh conversation has no persistent parent until its first dispatch.
    const bindSource = fields => input.action === 'list' ? fields : kernel.enqueue(fields);
    let source;
    if (ordinary) {
      const threadId = ordinarySource(scope);
      if (!threadId || threadId.startsWith('pending:')) throw Object.assign(Error('来源会话已切换，请在原对话重试'), { statusCode: 409, publicWorkError: true });
      const providerId = await providerForThread(threadId) || await conversations?.getVerifiedProviderForThread?.(threadId);
      if (!providerId || !conversations) throw Object.assign(Error('来源对话未登记，请重新打开原对话后重试'), { statusCode: 404, publicWorkError: true });
      const status = execution.getStatus(threadId);
      if (!status.active || !status.turnId) throw Object.assign(Error('来源对话当前没有正在处理的请求，请从原对话重新发起'), { statusCode: 409, publicWorkError: true });
      const info = await conversations.getSessionResumeInfo(threadId, { readOnly: true });
      const actor = sourceActor(providerId, info?.model || '', threadId);
      source = kernel.tasksForThread(threadId).find(task => task.kind === 'external' && task.runtime.turnId === status.turnId)
        || await bindSource({ kind: 'external', requestKey: `source:${threadId}:${status.turnId}`,
          conversationId: threadId, lane: threadId, runtime: { threadId, turnId: status.turnId },
          source: { kind: 'conversation', threadId, providerId, cwd: info?.cwd || '', actor },
          title: '来源对话', instructions: '', suppressContinuation: true });
    } else if (employeeScope || scope.startsWith('conversation:')) {
      const binding = employeeScope ? null : bindings.findByRuntimeSession('codex', scope.slice('conversation:'.length));
      if (!employeeScope && binding?.conversationKind !== 'task') throw Object.assign(Error('任务对话不存在'), { statusCode: 404 });
      const employee = registry.require(employeeScope ? scope.slice('employee:'.length) : binding.agentId);
      const threadId = binding?.runtimeSessionId || employee.mainThreadId;
      const status = execution.getStatus(threadId);
      if (!status.active || !status.turnId) throw Object.assign(Error('来源对话当前没有正在处理的请求，请从原对话重新发起'), { statusCode: 409, publicWorkError: true });
      source = kernel.tasksForThread(threadId).find(task => task.runtime.turnId === status.turnId)
        || await bindSource({ kind: 'external', requestKey: `source:${threadId}:${status.turnId}`,
        agentId: employee.id, conversationId: binding?.conversationId || employee.conversationId || threadId, lane: threadId,
        runtime: { threadId, turnId: status.turnId }, title: binding?.title || '员工对话', instructions: '', suppressContinuation: true });
    } else {
      source = taskTarget(scope).task;
      if (source && terminalStates.has(source.state)) {
        const status = execution.getStatus(source.runtime.threadId);
        if (status.active && status.turnId && status.turnId !== source.runtime.turnId) source = await bindSource({
          kind: 'external', requestKey: `source:${source.runtime.threadId}:${status.turnId}`, agentId: source.agentId,
          conversationId: source.conversationId, lane: source.runtime.threadId,
          runtime: { threadId: source.runtime.threadId, turnId: status.turnId }, title: source.title, instructions: '', suppressContinuation: true,
        });
      }
    }
    if (!source || terminalStates.has(source.state) || source.cancelRequested) throw Object.assign(Error('来源任务已经结束'), { statusCode: 409 });
    if (input.action === 'list') return listSourceTasks(kernel, input, source, () => registry.list(), taskTarget);
    if (input.action === 'followup') {
      const { task: target, ledger } = taskTarget(input.taskId);
      if (conversations.isDeleted?.(target?.runtime?.threadId)) throw Object.assign(Error('任务对话已删除'), {statusCode:409});
      return followupTask({ kernel: ledger, source, target, input, queue, execution, clientFor, providerForThread,
        actor: handoffSource(source).actor, sourceOrigin: handoffSource(source) });
    }
    const background = input.action === 'background';
    if (!background && input.action !== 'delegate') throw Object.assign(Error('不支持的任务操作'), { statusCode: 400 });
    const agentId = background ? source.agentId : input.agentId;
    if (!background && source.agentId === agentId && agentId) throw Object.assign(Error('不能派给自己'), { statusCode: 400 });
    if (agentId) registry.require(agentId);
    else if (!background || source.source?.kind !== 'conversation' && source.source?.kind !== 'assistant') throw Object.assign(Error('执行员工不存在'), { statusCode: 400 });
    const selection = await routeForTask(modelProviders, null, input, kernel.summaries());
    const conversationId = handoffConversationId(source.id, input.requestId);
    const handoff = { requestId: input.requestId, agentId, background, title: input.title, instructions: input.instructions,
      ...selection,
      ...(background && input.waitForResult && { waitForResult: true }),
      conversationId, lane: conversationId, suppressContinuation: true,
      source: handoffSource(source) };
    let task;
    if (handoff.source.kind === 'conversation') {
      const requestKey = `handoff:${source.runtime.threadId}:${input.requestId}`;
      task = await kernel.enqueue({ ...handoff, kind: 'delegation', parentTaskId: source.id, requestKey });
    } else task = await kernel.delegate(source.id, handoff);
    const receipt=await taskStartupReceipt(kernel, task);
    if(ordinary && background && receipt.state==='running') receipt.nextStatusCheckAt=kernel.get(task.id)?.runtime?.panelCheck?.next;
    return receipt;
  }
  const projectFor = id => projectIdentity.get(id)?.root;
  const runtime = createNativeTaskRuntime({ log, modelProviders, latency, installationRoot: projectRoot, projectFor,
    resolve: async (task, controls, { recovering }) => {
    const agentless = !task.agentId;
    const targetRoot = task.source?.kind === 'assistant' && projectFor(task.source.projectId);
    let employee = agentless ? { id: '', name: task.source.actor?.name || 'Negus 助手', projectRoot: task.source.cwd || '',
      modelProviderId: task.source.providerId, model: '', reasoningEffort: '' } : registry.require(task.agentId);
    if (targetRoot) employee = { ...employee, projectRoot: targetRoot };
    const observed = ['external', 'followup'].includes(task.kind);
    const settings = taskModelSettings(task);
    if (!observed) {
      const route = task.runtime.modelProviderId ? { ...settings, model: settings.model || employee.model }
        : settings.modelProviderId ? modelProviders.resolveRoute(settings) : await backgroundTaskRoute(modelProviders);
      employee = { ...employee, ...route, reasoningEffort: settings.reasoningEffort || route.reasoningEffort || '' };
    }
    if (task.resume) employee = { ...employee, ...settings };
    const related = observed && kernel?.tasksForThread(task.runtime.threadId).find(candidate => candidate.runtime.modelProviderId);
    const employeeMain = observed && task.kind === 'external' && employee.mainThreadId === task.runtime.threadId;
    const modelProviderId = (employeeMain && employee.modelProviderId) || (observed && await providerForThread(task.runtime.threadId)) || task.runtime.modelProviderId || related?.runtime?.modelProviderId || employee.modelProviderId || 'current';
    if (!observed && !recovering) modelProviders?.assertChannelAvailable?.(modelProviderId);
    const modelExecution = { modelProviderId, model: employee.model, ...modelProviders?.channelAvailability?.(modelProviderId) };
    const client = observed ? await sourceClient(task.runtime.threadId, employee, modelProviderId)
      : await clientFor({ modelProviderId });
    let threadId = task.runtime.threadId;
    if (observed) {
      if (!recovering) {
        try {
          const response = await client.request('thread/read', { threadId, includeTurns: true });
          if (response.thread?.status?.type === 'notLoaded') throw Error('thread not loaded');
        } catch (error) {
          if (!/thread not loaded/i.test(error.message)) throw error;
          await resumeConversationThread(client, { ...executionPolicy, threadId });
        }
      }
      return { client, threadId, modelExecution };
    }
    if (!registerSession) throw Error('任务对话登记服务未连接');
    const register = () => registerTaskThread({ task, threadId, actor: employee, modelProviderId, cwd: employee.projectRoot,
      providerForThread, registerSession, bindings: agentless ? null : bindings,
      bindingScope: targetRoot ? { targetProjectId: task.source.projectId, executionRoot: targetRoot } : undefined });
    const taskInstructions = agentless
      ? conversationPrompt('', backgroundInstructions)
      : instructions(employee, task);
    const panelTask = agentless && task.background && task.source.kind === 'conversation';
    const notify = async (id, text) => {
      const submissionId = 'progress:' + task.id + ':' + id;
      const receipt = await queue.enqueue({ messageSender:reportSender({...task, agentName:employee.name}, 'progress'), threadId: task.source.threadId, submissionId, stableDispatchId: submissionId,
        text: `[Negus任务阶段结果 ${task.id}]\n阶段结果：${text}\n请汇报此阶段结果。后台任务仍在继续，不要再次派发。` });
      if (receipt.state === 'failed') throw Error(receipt.error || '阶段结果投递失败');
    };
    const reportProgress = !agentless && employeeProgress(kernel, task, employee, notify);
    const monitor = panelTask ? backgroundChecks({
      read:()=>kernel.get(task.id)?.runtime?.panelCheck,
      save:panelCheck=>controls.checkpoint({panelCheck}),
      probe:async()=>{
        const turnId=kernel.get(task.id)?.runtime?.turnId;
        const snapshot=await client.request('thread/read',{threadId,includeTurns:true});
        const turn=snapshot.thread?.turns?.find(x=>x.id===turnId);
        if(!turn)throw Error('未找到本次执行');
        return turn.status;
      },
      notify,
    }) : null;
    const watch = {
      ...(monitor && { onStarted: async () => { checks.set(task.id, monitor); await monitor.start(); } }),
      ...(task.background && { onFinished: () => {
        monitor?.close();
        checks.delete(task.id);
        runtimeMcp?.release('background:' + task.id);
      } }),
    };
    if (!recovering && controls.signal.aborted) return { client, threadId: threadId || 'cancelled-before-start', input: [] };
    const options = taskThreadOptions(executionPolicy, taskInstructions, task.background
      ? { ...backgroundToolConfig, ...(!recovering && backgroundMcp(task, employee, modelExecution, panelTask, reportProgress)) }
      : tools.config(task.id, reportProgress), employee.model);
    if (recovering) {
      if (threadId) await register();
      return { client, threadId, modelExecution, ...watch };
    }
    let previousTurnIds = [];
    if (threadId) {
      try {
        await register();
        if (task.source?.kind === 'assistant' && options.config?.['mcp_servers.negus']) {
          await unloadIdleThread(client, threadId);
        }
        const resumed = await resumeConversationThread(client, { ...options, threadId });
        previousTurnIds = (resumed?.thread?.turns || []).map(turn => turn.id);
        await controls.checkpoint({ threadId, modelProviderId, model: employee.model, reasoningEffort: employee.reasoningEffort });
      } catch (error) { throw Object.assign(error, { ambiguous: true }); }
    } else {
      const started = await startConversationThread(client, { ...options, cwd: employee.projectRoot, ephemeral: false, serviceName: 'negus' });
      threadId = started.thread.id;
      await controls.checkpoint({ threadId, modelProviderId, model: employee.model, reasoningEffort: employee.reasoningEffort,
        registrationPending: true });
      try {
        await register();
        await client.request('thread/name/set', { threadId, name: task.title });
      } catch (error) { throw Object.assign(error, { ambiguous: true }); }
    }
    if (!task.resume) await kernel.recordInput(task.id, { requestId: 'initial', submissionId: task.id, text: task.instructions,
      actor: task.source?.actor || (task.source?.agentId ? { id: task.source.agentId, name: registry.require(task.source.agentId).name } : null) });
    const parent = task.source?.action === 'task_delegate' && kernel.get(task.parentTaskId);
    const additionalContext = parent
      ? { 'negus.parent': { kind: 'application', value: [parent.instructions, parent.result].filter(Boolean).join('\n') } }
      : task.source?.action === 'task_followup' ? museMessages.turnContext(threadId) : {};
    if (task.background && !task.resume) additionalContext['negus.task'] = {
      kind: 'application',
      value: '当前对话已创建，标题和编号仅作识别：' + JSON.stringify({ title: task.title, threadId }),
    };
    if (targetRoot) additionalContext['negus.project'] = {
      kind: 'application', value: '回忆某个标题下的约定、旧消息或讨论时，默认先用 conversation_list 按标题过滤，再用 message_list 读取。只总结原文事实。用户未指定本地资料时，不遍历磁盘找聊天内容。当前任务所属项目编号（project）：' + task.source.projectId,
    };
    return { client, threadId, modelExecution, previousTurnIds, ...watch,
      ...(monitor ? { startFields: () => ({ panelCheck: { next: Date.now() + checkWindow } }) } : {}),
      input: [{ type: 'text', text: task.instructions, text_elements: [] }],
      turnOptions: { cwd: employee.projectRoot, ...turnExecutionPolicy, developerInstructions: taskInstructions,
        ...(Object.keys(additionalContext).length && { additionalContext }),
        clientUserMessageId: task.id, ...(employee.reasoningEffort ? { effort: employee.reasoningEffort } : {}) } };
  } });
  const belongs = thread => kernel?.tasksForThread(thread.id).find(task => task.kind !== 'external');
  const publicTasks = () => kernel.list().filter(task => task.kind !== 'external').map(task => {
    if (task.source?.kind === 'assistant') {
      const actor = task.source.actor;
      actor.name = actorName(actor.id.slice('external:'.length));
      for (const step of task.progress || []) if (step.actor?.id === actor.id) step.actor = actor;
    }
    const route = taskModelSettings(task);
    const agentName = task.agentId ? registry.require(task.agentId).name
      : sourceActor(route.modelProviderId, route.model).name;
    return { ...task, employeeId: task.agentId || '', threadId: task.runtime.threadId || '', agentName };
  });
  const visibleProviderTasks = threadId => providerTasks(threadId).filter(task => task.conversationId !== task.source?.roomId);
  const attribution = createTaskAttribution({
    conversations, registry, bindings, original, creatorForThread: id => kernel.creatorForThread(id),
    backgroundForThread: id => kernel.backgroundForThread(id),
    tasksForThread: threadId => [...kernel.tasksForThread(threadId), ...providerTasks(threadId)],
  });
  const delivery = createResultDelivery({
    taskById: id => kernel.get(id), recordInput: (...args) => kernel.recordInput(...args), closing: () => closing,
    releaseDirectory, execution, registry, sourceClient, sourceActor, queue,
  });
  kernel = await createTaskKernel({ deferStart: true, stateFile: path.join(stateRoot, 'tasks.json'), log, runtime,
    prepareTask: (task, parent) => prepareAssistantTask(task, parent, { registry, bindings, projectIdentity, conversations }),
    broadcast(event) {
      if (!['task_accepted', 'task_progress', 'task_started', 'task_terminal'].includes(event.event)) return broadcast(event);
      const task = kernel?.get(event.taskId);
      if (event.event === 'task_terminal') runtimeMcp?.release('background:' + event.taskId);
      if (task?.runtime.threadId && task.background) broadcast({ type: 'sessions_changed', threadId: task.runtime.threadId });
      broadcast(event);
    },
    recoverDelivery: delivery.recoverDelivery,
    onDeliveryState: (task, stage) => {
      if (task.kind === 'external' || task.kind === 'followup' && !task.assistantFollowup) return;
      latency?.turn(task.runtime.threadId,task.runtime.turnId,stage);
    },
    validate: input => {
      if (input.source?.kind === 'assistant') {
        if (input.agentId) registry.require(input.agentId);
        return;
      }
      if (input.source?.kind === 'conversation' && !input.agentId) {
        if (!input.source.threadId || !input.source.providerId || !input.source.actor?.id) throw Error('普通来源信息不完整');
      } else registry.require(input.agentId);
      if (input.kind === 'external' && (!input.runtime.threadId || !input.runtime.turnId)) throw Error('缺少来源执行信息'); },
    deliver: async ({ id, task, retryRequested, attempts }) => {
      if (task.kind === 'dot') return { internal: true }; // Ledger rows left by the removed Dot never reached a conversation.
      if (task.kind === 'external' || (task.kind === 'followup' && !task.assistantFollowup)) return { nativeTurnId: task.runtime.turnId };
      if (task.kind === 'followup' && task.cancelRequested) return { nativeTurnId: task.runtime.turnId };
      if (task.assistantFollowup) task.source = task.assistantFollowup.source || handoffSource(taskTarget(task.assistantFollowup.sourceTaskId).task);
      tools.release(task.id);
      if (task.source?.kind === 'assistant') {
        const event = await deliverAssistantResult(modelProviders.modelEvents.events, task, attempts);
        if (!task.source.threadId) return event;
        return { ...event, ...await delivery.send({ id, task, retryRequested }) };
      }
      return delivery.send({ id, task, retryRequested });
    },
  });
  let threadIds;
  try {
    const lists = await Promise.all([conversations.listSessions("all", false), conversations.listSessions("all", true)]);
    if (!lists.every(Array.isArray)) throw new Error('会话列表格式错误');
    threadIds = new Set(lists.flat().map(session => session.threadId));
  } catch (error) {
    log({ event: 'task_cleanup_skipped', code: error?.code || 'session_list_failed' });
  }
  // Deliberately deleted chats are not lost tasks: retain the audit ledger.
  if (threadIds) for (const task of kernel.summaries()) {
    if (conversations.isDeleted?.(task.runtime.threadId)) threadIds.add(task.runtime.threadId);
  }
  await kernel.start(threadIds);
  // Repair pre-upgrade timeouts from the actual source history, never from queue absence.
  async function recoverLateReceipts() {
    for (const row of kernel.deliveries()) {
      if (closing) return;
      if (row.state !== 'failed' || !/^回传队列等待超时|^来源历史缺少结果通知|^核对来源历史超时/u.test(row.error || '')) continue;
      const task = kernel.get(row.taskId);
      if (!task) continue;
      try {
        const receipt = await delivery.lateReceipt(task);
        if (receipt) await kernel.confirmLateDelivery(row.id, receipt);
      } catch (error) { log({event:'task_receipt_check_failed', taskId:row.taskId, code:error.code}); }
    }
  }
  void recoverLateReceipts().catch(error => log({event:'task_receipt_check_failed', code:error.code}));
  // FEAT-001: completed tasks stay in the directory and need their original conversation binding too.
  for (const task of kernel.list()) {
    if (conversations.isDeleted?.(task.runtime.threadId) || !terminalStates.has(task.state) || ['external', 'followup'].includes(task.kind) || !task.runtime.threadId || !task.conversationId || !task.agentId
      || bindings.findByRuntimeSession?.('codex', task.runtime.threadId)?.conversationId === task.conversationId) continue;
    await bindTaskThread(bindings, task);
  }
  return { ...original,
    ...assistantTaskOperations({ kernel, modelProviders, registry, projectRoot }),
    registerExistingBackground: async input => {
      const session = await conversations.registerExistingBackground(input);
      broadcast({ type: 'sessions_changed', threadId: session.threadId });
      return session;
    },
    onProtocolMessage: async event => {
      await original.onProtocolMessage?.(event);
      for (const provider of taskProviders.values()) {
        try { await provider.onProtocolMessage?.(event); }
        catch (error) { log({ event: 'task_provider_event_failed', error: error.message }); }
      }
      if (!['turn/started', 'turn/completed', 'item/started', 'item/completed'].includes(event.method)) return;
      const threadId = event.params?.threadId;
      const turnId = event.params?.turn?.id || event.params?.turnId;
      const submission = event.method === 'item/completed' && protocolUserSubmission(event.params.item);
      if (submission && submission.startsWith('result:result:')) {
        const task = kernel.get(submission.slice('result:result:'.length));
        if (task && delivery.received(task, threadId, event.params.item))
          await kernel.confirmLateDelivery('result:' + task.id, { threadId, turnId, acknowledged:true });
      }
      const binding = bindings.findByRuntimeSession?.('codex', threadId);
      const tracked = kernel.tasksForThread(threadId);
      const known = tracked.find(task => task.kind !== 'external');
      if (known?.kind === 'assistant' || !turnId || (binding?.conversationKind !== 'task' && !known) || (original.ownsThread(threadId) && !known)) return;
      const existing = tracked.find(task => task.kind === 'followup' && task.runtime.turnId === turnId);
      if (existing?.assistantFollowup || existing?.cancelRequested) return;
      // An accepted submission belongs to the targeted record, including a previous followup.
      const candidates = tracked.filter(task => task.kind !== 'external' && task.runtime.turnId !== turnId).flatMap(task =>
        (task.inputs || []).filter(input => input.accepted && !input.cancelled && input.sourceTaskId && input.submissionId)
          .map(input => ({ parentTaskId: task.id, submissionId: input.submissionId, sourceTaskId: input.sourceTaskId, source: input.source })));
      const directItems = [...(event.params?.turn?.items || []), event.params?.item].filter(Boolean);
      const match = items => {
        const messages = items.filter(item => item.type === 'userMessage');
        return candidates.find(input => containsSubmittedInput(messages, input.submissionId));
      };
      let matched = match(directItems);
      if (!matched && candidates.length && event.method === 'turn/completed') {
        const providerId = await providerForThread(threadId) || known?.runtime.modelProviderId;
        const client = await clientFor({ modelProviderId: providerId });
        const history = await client.request('thread/read', { threadId, includeTurns: true });
        matched = match(history.thread?.turns?.find(turn => turn.id === turnId)?.items || []);
      }
      if (existing) {
        if (matched) await kernel.attributeFollowup(existing.id, matched);
        return;
      }
      if (tracked.some(task => !terminalStates.has(task.state))) return;
      if (!directItems.some(item => item.type === 'userMessage') && !['turn/started', 'turn/completed'].includes(event.method)) return;
      if (!known) return;
      const { modelProviderId: routeProviderId, model: routeModel, reasoningEffort: routeEffort } = taskModelSettings(known);
      await kernel.enqueue({ kind: 'followup', requestKey: `followup:${threadId}:${turnId}`,
        conversationId: binding?.conversationId || known.conversationId, lane: threadId, agentId: binding?.agentId || known.agentId,
        source: known.source, parentTaskId: known.parentTaskId, ...(matched && { assistantFollowup: matched }),
        ...(routeProviderId ? { modelProviderId: routeProviderId } : {}), ...(routeModel ? { model: routeModel } : {}),
        ...(routeEffort ? { reasoningEffort: routeEffort } : {}), ...(known.taskRouting ? { taskRouting: known.taskRouting } : {}),
        title: binding?.title || known.title || '任务对话', instructions: '', runtime: { threadId, turnId,
          modelProviderId: routeProviderId, model: routeModel, reasoningEffort: routeEffort }, suppressContinuation: true });
    },
    leaderConfig: employeeId => tools.config(`employee:${employeeId}`),
    runtimeOptions: thread => {
      if (thread.fresh) {
        const pending = ordinaryScope(`pending:${randomUUID()}`);
        return { resume: { ...executionPolicy, config: tools.config(pending) },
          bindThread: id => tools.bind(pending, ordinaryScope(id)) };
      }
      const task = belongs(thread) || providerTasks(thread.id).find(candidate => candidate.background);
      const binding = bindings.findByRuntimeSession?.('codex', thread.id);
      if (!task && binding?.conversationKind !== 'task') {
        const existing = original.runtimeOptions(thread);
        if (existing || original.ownsThread(thread.id) || registry.list().some(employee => employee.mainThreadId === thread.id)) return existing;
        const config = tools.config(ordinaryScope(thread.id));
        return { ordinaryConversation: true, reloadToolsWhenIdle: Boolean(config['mcp_servers.negus']), resume: { ...executionPolicy, config },
          turn: { ...turnExecutionPolicy } };
      }
      if (!task && original.ownsThread(thread.id)) return original.runtimeOptions(thread);
      return taskConversationOptions({ thread, task, binding, registry, tools, instructions, museMessages, backgroundConversationMcp });
    },
    ownsThread: threadId => Boolean(belongs({ id: threadId })) || original.ownsThread(threadId)
      || bindings.findByRuntimeSession?.('codex', threadId)?.conversationKind === 'task',
    list: employeeId => [...original.list(employeeId), ...publicTasks().filter(task => !employeeId || task.agentId === employeeId)],
    directoryEntries: employeeId => {
      const entries = original.directoryEntries(employeeId);
      const tasks = kernel.summaries().filter(task => task.kind !== 'external').concat(visibleProviderTasks());
      for (const task of tasks) {
        const threadId = task.runtime.threadId;
        if (!task.agentId || !threadId || task.archived || (employeeId && task.agentId !== employeeId)) continue;
        const status = execution.getStatus(threadId);
        entries.push({
          employeeId: task.agentId, id: threadId, threadId, conversationId: task.conversationId, title: task.title,
          createdBy: 'assistant', creatorName: task.source?.actor?.name,
          ...(task.kind === 'assistant' && {
            role:'task', agentId:task.agentId, agentName:registry.require(task.agentId).name,
            ...conversations.taskMetadata(threadId),
          }),
          lastActivityAt: task.updatedAt, targetProjectId: task.source?.projectId || null,
          status: status.active ? status : { ...status, active: !terminalStates.has(task.state),
            phase: task.state, label: task.state, detail: task.error || '' },
        });
      }
      return entries;
    },
    cancelRelatedTasks: async (threadId, turnId) => {
      if (!threadId || !turnId) return;
      const roots = kernel.tasksForThread(threadId).filter(task => task.runtime.turnId === turnId).map(task => task.id);
      if (!roots.length) return;
      const children = kernel.descendants(roots, false);
      await Promise.all(roots.map(id => kernel.cancel(id, { suppressContinuation: true, skipNativeInterrupt: true })));
      await Promise.all(children.filter(task => !terminalStates.has(task.state))
        .map(task => kernel.cancel(task.id, { suppressContinuation: true })));
    },
    deletionGuard: kernel.deletionGuard,
    tasks: publicTasks, onTaskCommit: kernel.onTaskCommit, deliveries: kernel.deliveries, cancelTask: kernel.cancel, reconcileTask: kernel.reconcile, retryDelivery: kernel.retryDelivery,
    ...attribution,
    providerForThread: threadId => (belongs({ id: threadId }) || visibleProviderTasks(threadId)[0])?.runtime.modelProviderId,
    taskTarget,
    registerTaskProvider: (id, provider) => taskProviders.set(id, provider),
    releaseHold: kernel.releaseHold, releaseTurns: kernel.releaseTurns,
    pauseRelease: kernel.pauseRelease, resumeRelease: kernel.resumeRelease,
    releaseBlocked: () => original.hasPendingWork() || kernel.releaseBlocked(),
    hasPendingWork: () => original.hasPendingWork() || kernel.hasPendingWork(),
    close: async () => { closing = true; await kernel.close(); await tools.close(); await original.close(); },
  };
}
