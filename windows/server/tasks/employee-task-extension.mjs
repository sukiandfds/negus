import { prepareAssistantTask, assistantTaskOperations, deliverAssistantResult } from './assistant-work.mjs';
import { actorName } from '../external-assistant/access.mjs';
import { createResultDelivery } from './task-delivery.mjs';
import { backgroundChecks, checkWindow } from '../status-panel/task-check.mjs';
import { handoffConversationId, bindTaskThread, registerTaskThread, taskThreadOptions, taskConversationOptions } from "./task-thread.mjs";
import { startConversationThread, resumeConversationThread } from "../execution/protocol.mjs";
import { containsSubmittedInput } from "../conversations/message-identity.mjs";
import { taskStartupReceipt } from "./task-startup.mjs";
import { backgroundTaskRoute, routeForTask } from './model-policy.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createTaskKernel, terminalStates } from './task-kernel.mjs';
import { createNativeTaskRuntime } from './native-task-runtime.mjs';
import { createTaskTools } from './task-tools.mjs';
import { conversationPrompt, workerInstructions as backgroundInstructions } from '../conversations/conversation-prompt.mjs';
import { backgroundToolConfig, executionPolicy, turnExecutionPolicy } from '../execution/execution-policy.mjs';
import { followupTask } from './task-followup.mjs';
import { createTaskAttribution } from './task-attribution.mjs';

// Adapts the same kernel to employee conversations and existing task conversations.
export async function extendEmployeeTasks(original, { stateRoot, projectRoot, projectIdentity, museMessages, registry, modelProviders, appServerClient,
  releaseDirectory, bindings, execution, queue, conversations, registerSession, providerForThread = async () => null, broadcast = () => {} }) {
  let kernel;
  let closing = false;
  const taskProviders = new Map();
  const providerTasks = threadId => [...taskProviders.values()].flatMap(provider => {
    if (threadId === undefined) return provider.summaries?.() ?? provider.tasks();
    return provider.tasksForThread?.(threadId) ?? provider.tasks().filter(task => task.runtime?.threadId === threadId);
  });
  const log = event => console.log(JSON.stringify({ scope: 'negus-tasks', channel: 'employee', at: new Date().toISOString(), ...event }));
  const clientFor = employee => modelProviders ? modelProviders.getClient(modelProviders.resolveRoute({ modelProviderId: employee.modelProviderId || 'current', model: employee.model || '' })) : appServerClient;
  // Employee conversations keep their public ID when a provider switch creates a new native thread.
  const employeeSourceClient = async (employee, threadId) => {
    const nativeId = employee.runtimeThreadIds?.at(-1) || threadId;
    const client = await clientFor({ ...employee, model: '' });
    if (nativeId === threadId) return client;
    return {
      request: (method, params, options) => client.request(method, { ...params, threadId: nativeId }, options),
      subscribe: callback => client.subscribe(event => callback(event?.params?.threadId === nativeId
        ? { ...event, params: { ...event.params, threadId } } : event)),
      subscribeHealth: callback => client.subscribeHealth?.(callback),
    };
  };
  const ordinaryScope = threadId => `ordinary:${threadId}`;
  const sourceActor = (providerId, model, sourceThreadId = '') => {
    const provider = modelProviders?.providers?.().find(entry => entry.id === providerId);
    const named = provider?.models?.find(entry => entry.model === model);
    return { id: sourceThreadId ? `assistant:${sourceThreadId}` : `assistant:${providerId || 'current'}:${model || 'default'}`,
      name: named?.displayName || model || 'Negus 助手' };
  };
  const instructions = (employee, task) => conversationPrompt(employee.instructions, task?.background ? backgroundInstructions
    : task?.kind === 'delegation' ? `你是任务 ${task.id} 的受派执行人，已接单。直接在本单执行；要求本人完成或禁止转派时，不另建任务、不转给同事。完成后直接在本单回复，结果由系统回传。` : '');
  const followup = async (source, input) => {
    const target = kernel.get(input.taskId);
    const sameSource = target?.source?.threadId === source.runtime.threadId;
    if (!target || !sameSource || !target.runtime.threadId || !input.requestId || !input.instructions?.trim())
      throw Object.assign(Error('不能继续此后台任务'), { statusCode: 403 });
    return followupTask({ kernel, source, target, input, queue, execution, clientFor, providerForThread,
      actor: source.source?.actor || (source.agentId ? { id: source.agentId, name: registry.require(source.agentId).name } : null) });
  };
  const checks = new Map();
  const reports = await createTaskTools({ progressOnly: true, invoke: async (taskId,input) => {
    const monitor=checks.get(taskId);
    if(!monitor || input.action!=='progress' || !input.requestId || !input.text?.trim()) throw Error('后台任务未运行或缺少阶段结果');
    await monitor.progress(input.requestId,input.text.trim());
    return {reported:true};
  }});
 const tools = await createTaskTools({ background: true, invoke: async (scope, input) => {
    if (kernel.releaseHold() && input.action !== 'list') throw Object.assign(Error('发布期间暂停派发'), { statusCode: 503 });
    const employeeScope = scope.startsWith('employee:');
    const ordinary = scope.startsWith('ordinary:');
    let source;
    if (ordinary) {
      const threadId = scope.slice('ordinary:'.length);
      const providerId = await providerForThread(threadId) || await conversations?.getVerifiedProviderForThread?.(threadId);
      if (!providerId || !conversations) throw Object.assign(Error('来源对话未登记'), { statusCode: 404 });
      const status = execution.getStatus(threadId);
      if (!status.active || !status.turnId) throw Object.assign(Error('来源对话当前没有正在处理的请求'), { statusCode: 409 });
      const info = await conversations.getSessionResumeInfo(threadId, { readOnly: true });
      const actor = sourceActor(providerId, info?.model || '', threadId);
      source = kernel.tasksForThread(threadId).find(task => task.kind === 'external' && task.runtime.turnId === status.turnId)
        || await kernel.enqueue({ kind: 'external', requestKey: `source:${threadId}:${status.turnId}`,
          conversationId: threadId, lane: threadId, runtime: { threadId, turnId: status.turnId },
          source: { kind: 'conversation', threadId, providerId, cwd: info?.cwd || '', actor },
          title: '来源对话', instructions: '', suppressContinuation: true });
    } else if (employeeScope || scope.startsWith('conversation:')) {
      const binding = employeeScope ? null : bindings.findByRuntimeSession('codex', scope.slice('conversation:'.length));
      if (!employeeScope && binding?.conversationKind !== 'task') throw Object.assign(Error('任务对话不存在'), { statusCode: 404 });
      const employee = registry.require(employeeScope ? scope.slice('employee:'.length) : binding.agentId);
      const threadId = binding?.runtimeSessionId || employee.mainThreadId;
      const status = execution.getStatus(threadId);
      if (!status.active || !status.turnId) throw Object.assign(Error('来源对话当前没有正在处理的请求'), { statusCode: 409 });
      source = kernel.tasksForThread(threadId).find(task => task.runtime.turnId === status.turnId)
        || await kernel.enqueue({ kind: 'external', requestKey: `source:${threadId}:${status.turnId}`,
        agentId: employee.id, conversationId: binding?.conversationId || employee.conversationId || threadId, lane: threadId,
        runtime: { threadId, turnId: status.turnId }, title: binding?.title || '员工对话', instructions: '', suppressContinuation: true });
    } else {
      source = kernel.get(scope);
      if (source && terminalStates.has(source.state)) {
        const status = execution.getStatus(source.runtime.threadId);
        if (status.active && status.turnId && status.turnId !== source.runtime.turnId) source = await kernel.enqueue({
          kind: 'external', requestKey: `source:${source.runtime.threadId}:${status.turnId}`, agentId: source.agentId,
          conversationId: source.conversationId, lane: source.runtime.threadId,
          runtime: { threadId: source.runtime.threadId, turnId: status.turnId }, title: source.title, instructions: '', suppressContinuation: true,
        });
      }
    }
    if (!source || terminalStates.has(source.state) || source.cancelRequested) throw Object.assign(Error('来源任务已经结束'), { statusCode: 409 });
    if (input.action === 'list') return { delegates: source.agentId && !source.background
      ? registry.list().filter(employee => employee.id !== source.agentId).map(({ id, name, responsibility }) => ({ id, name, responsibility })) : [],
      tasks: kernel.list().filter(task => task.parentTaskId === source.id || (source.source?.kind === 'conversation'
      ? task.source?.threadId === source.runtime.threadId : task.agentId === source.agentId)) };
    if (source.background) throw Object.assign(Error('后台执行者不能再次派工'), { statusCode: 409 });
    if (input.action === 'followup') {
      return followup(source, input);
    }
    const background = input.action === 'background';
    if (!background && input.action !== 'delegate') throw Object.assign(Error('不支持的任务操作'), { statusCode: 400 });
    const agentId = background ? source.agentId : input.agentId;
    if (!background && source.agentId === agentId && agentId) throw Object.assign(Error('不能派给自己'), { statusCode: 400 });
    if (agentId) registry.require(agentId);
    else if (source.source?.kind !== 'conversation' || !background) throw Object.assign(Error('执行员工不存在'), { statusCode: 400 });
    const selection = await routeForTask(modelProviders, null, input, kernel.summaries());
    const conversationId = handoffConversationId(source.id, input.requestId);
    const handoff = { requestId: input.requestId, agentId, background, title: input.title, instructions: input.instructions,
      ...selection,
      conversationId, lane: conversationId, suppressContinuation: true,
      source: source.source?.kind === 'conversation' ? source.source
        : { threadId: source.runtime.threadId, agentId: source.agentId, conversationId: source.conversationId,
          actor: { id: source.agentId, name: registry.require(source.agentId).name } } };
    let task;
    if (source.source?.kind === 'conversation') {
      const requestKey = `handoff:${source.runtime.threadId}:${input.requestId}`;
      task = await kernel.enqueue({ ...handoff, kind: 'delegation', parentTaskId: source.id, requestKey });
    } else task = await kernel.delegate(source.id, handoff);
    const receipt=await taskStartupReceipt(kernel, task);
    if(ordinary && background && receipt.state==='running') receipt.nextStatusCheckAt=kernel.get(task.id)?.runtime?.panelCheck?.next;
    return receipt;
  } });
  const projectFor = id => projectIdentity.get(id)?.root;
  const runtime = createNativeTaskRuntime({ log, modelProviders, installationRoot: projectRoot, projectFor,
    resolve: async (task, controls, { recovering }) => {
    const agentless = !task.agentId;
    const targetRoot = task.source?.kind === 'assistant' && projectFor(task.source.projectId);
    let employee = agentless ? { id: '', name: task.source.actor?.name || 'Negus 助手', projectRoot: task.source.cwd || '',
      modelProviderId: task.source.providerId, model: '', reasoningEffort: '' } : registry.require(task.agentId);
    if (targetRoot) employee = { ...employee, projectRoot: targetRoot };
    if (!['external', 'followup'].includes(task.kind)) employee = { ...employee, ...(task.modelProviderId
      ? { ...modelProviders.resolveRoute({ modelProviderId: task.modelProviderId, model: task.model }), reasoningEffort: task.reasoningEffort || '' }
      : task.runtime.modelProviderId
        ? { modelProviderId: task.runtime.modelProviderId, model: task.runtime.model || employee.model, reasoningEffort: task.runtime.reasoningEffort ?? employee.reasoningEffort }
        : await backgroundTaskRoute(modelProviders)),
      ...(task.reasoningEffort ? { reasoningEffort: task.reasoningEffort } : {}) };
    if (task.resume) employee = { ...employee, model: task.runtime.model, reasoningEffort: task.runtime.reasoningEffort };
    const observed = ['external', 'followup'].includes(task.kind);
    const related = observed && kernel?.tasksForThread(task.runtime.threadId).find(candidate => candidate.runtime.modelProviderId);
    const employeeMain = observed && task.kind === 'external' && employee.mainThreadId === task.runtime.threadId;
    const modelProviderId = (employeeMain && employee.modelProviderId) || (observed && await providerForThread(task.runtime.threadId)) || task.runtime.modelProviderId || related?.runtime?.modelProviderId || employee.modelProviderId || 'current';
    if (!observed && !recovering) modelProviders?.assertChannelAvailable?.(modelProviderId);
    const modelExecution = { modelProviderId, model: employee.model, ...modelProviders?.channelAvailability?.(modelProviderId) };
    const client = employeeMain ? await employeeSourceClient(employee, task.runtime.threadId)
      : await clientFor({ ...employee, modelProviderId, ...(observed ? { model: '' } : {}) });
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
    const monitor = panelTask && backgroundChecks({
      read:()=>kernel.get(task.id)?.runtime?.panelCheck,
      save:panelCheck=>controls.checkpoint({panelCheck}),
      probe:async()=>{
        const turnId=kernel.get(task.id)?.runtime?.turnId;
        const snapshot=await client.request('thread/read',{threadId,includeTurns:true});
        const turn=snapshot.thread?.turns?.find(x=>x.id===turnId);
        if(!turn)throw Error('未找到本次执行');
        return turn.status;
      },
      notify:async(id,text)=>{
        const receipt=await queue.enqueue({threadId:task.source.threadId,submissionId:'progress:'+task.id+':'+id,
          stableDispatchId:'progress:'+task.id+':'+id,text:`[Negus任务阶段结果 ${task.id}]\n阶段结果：${text}\n请汇报此阶段结果。后台任务仍在继续，不要再次派发。`});
        if(receipt.state==='failed')throw Error(receipt.error||'阶段结果投递失败');
      }
    });
    const watch = monitor ? {onStarted:async()=>{checks.set(task.id,monitor);await monitor.start();},onFinished:()=>{monitor.close();checks.delete(task.id);reports.release(task.id);}} : {};
    const options = taskThreadOptions(executionPolicy, taskInstructions, panelTask ? {...backgroundToolConfig,...reports.config(task.id)} : task.background ? backgroundToolConfig : tools.config(task.id), employee.model);
    if (recovering) {
      if (threadId) await register();
      return { client, threadId, modelExecution, ...watch };
    }
    if (controls.signal.aborted) return { client, threadId: threadId || 'cancelled-before-start', input: [] };
    let previousTurnIds = [];
    if (threadId) {
      try {
        await register();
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
      : task.source?.action === 'task_followup' ? museMessages.turnContext(threadId) : undefined;
    return { client, threadId, modelExecution, previousTurnIds, ...watch,
      ...(monitor ? { startFields: () => ({ panelCheck: { next: Date.now() + checkWindow } }) } : {}),
      input: [{ type: 'text', text: task.instructions, text_elements: [] }],
      turnOptions: { cwd: employee.projectRoot, ...turnExecutionPolicy, developerInstructions: taskInstructions,
        ...(additionalContext && { additionalContext }),
        clientUserMessageId: task.id, ...(employee.reasoningEffort ? { effort: employee.reasoningEffort } : {}) } };
  } });
  const belongs = thread => kernel?.tasksForThread(thread.id).find(task => task.kind !== 'external');
  const publicTasks = () => kernel.list().filter(task => task.kind !== 'external').map(task => {
    if (task.source?.kind === 'assistant') {
      const actor = task.source.actor;
      actor.name = actorName(actor.id.slice('external:'.length));
      for (const step of task.progress || []) if (step.actor?.id === actor.id) step.actor = actor;
    }
    const agentName = task.agentId ? registry.require(task.agentId).name
      : sourceActor(task.runtime.modelProviderId || task.modelProviderId, task.runtime.model || task.model).name;
    return { ...task, employeeId: task.agentId || '', threadId: task.runtime.threadId || '', agentName };
  });
  const visibleProviderTasks = threadId => providerTasks(threadId).filter(task => task.conversationId !== task.source?.roomId);
  const attribution = createTaskAttribution({
    conversations, registry, bindings, original,
    tasksForThread: threadId => [...kernel.tasksForThread(threadId), ...providerTasks(threadId)],
  });
  const delivery = createResultDelivery({
    taskById: id => kernel.get(id), recordInput: (...args) => kernel.recordInput(...args), closing: () => closing,
    releaseDirectory, execution, registry, providerForThread, employeeSourceClient, clientFor, sourceActor, queue,
  });
  kernel = await createTaskKernel({ stateFile: path.join(stateRoot, 'tasks.json'), runtime, log,
    prepareTask: (task, parent) => prepareAssistantTask(task, parent, { registry, bindings, projectIdentity, conversations }),
    broadcast(event) {
      if (!['task_accepted', 'task_progress', 'task_started', 'task_terminal'].includes(event.event)) return broadcast(event);
      const task = kernel?.get(event.taskId);
      if (task?.runtime.threadId && task.background) broadcast({ type: 'sessions_changed', threadId: task.runtime.threadId });
      broadcast(event);
    },
    recoverDelivery: delivery.recoverDelivery,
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
      if (task.kind === 'external' || (task.kind === 'followup' && !task.assistantFollowup)) return { nativeTurnId: task.runtime.turnId };
      tools.release(task.id);
      if (task.source?.kind === 'assistant') {
        return deliverAssistantResult(modelProviders.modelEvents.events, task, attempts);
      }
      return delivery.send({ id, task, retryRequested });
    },
  });
  // FEAT-001: completed tasks stay in the directory and need their original conversation binding too.
  for (const task of kernel.list()) {
    if (!terminalStates.has(task.state) || ['external', 'followup'].includes(task.kind) || !task.runtime.threadId || !task.conversationId || !task.agentId
      || bindings.findByRuntimeSession?.('codex', task.runtime.threadId)?.conversationId === task.conversationId) continue;
    await bindTaskThread(bindings, task);
  }
  return { ...original,
    ...assistantTaskOperations({ kernel, modelProviders, registry }),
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
      const binding = bindings.findByRuntimeSession?.('codex', threadId);
      const tracked = kernel.tasksForThread(threadId);
      const known = tracked.find(task => task.kind !== 'external');
      if (known?.kind === 'assistant' || !turnId || (binding?.conversationKind !== 'task' && !known) || (original.ownsThread(threadId) && !known)) return;
      const candidates = tracked.filter(task => task.kind !== 'followup');
      const directItems = [...(event.params?.turn?.items || []), event.params?.item].filter(Boolean);
      let userItems = directItems.filter(item => item.type === 'userMessage');
      if (!userItems.length && event.method === 'turn/completed') {
        const providerId = await providerForThread(threadId) || known?.runtime.modelProviderId;
        const client = await clientFor({ modelProviderId: providerId, model: '' });
        const history = await client.request('thread/read', { threadId, includeTurns: true });
        userItems = history.thread?.turns?.find(turn => turn.id === turnId)?.items?.filter(item => item.type === 'userMessage') || [];
      }
      const matched = candidates.flatMap(task => (task.inputs || []).flatMap(input => containsSubmittedInput(userItems, input.submissionId) ? [{ task, input }] : []))[0];
      const existing = tracked.find(task => task.kind === 'followup' && task.runtime.turnId === turnId);
      if (existing) {
        if (matched && !existing.assistantFollowup) {
          await kernel.attributeFollowup(existing.id, matched.task.id, matched.input.submissionId, matched.input.sourceTaskId);
        }
        return;
      }
      if (tracked.some(task => !terminalStates.has(task.state))) return;
      if (!userItems.length && !['turn/started', 'turn/completed'].includes(event.method)) return;
      if (!known) return;
      const routeProviderId = known.modelProviderId || known.runtime.modelProviderId;
      const routeModel = known.model || known.runtime.model;
      const routeEffort = known.reasoningEffort || known.runtime.reasoningEffort;
      await kernel.enqueue({ kind: 'followup', requestKey: `followup:${threadId}:${turnId}`,
        conversationId: binding?.conversationId || known.conversationId, lane: threadId, agentId: binding?.agentId || known.agentId,
        source: known.source, parentTaskId: known.parentTaskId, ...(matched ? { assistantFollowup: { parentTaskId: matched.task.id, submissionId: matched.input.submissionId, sourceTaskId: matched.input.sourceTaskId } } : {}),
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
        return { ordinaryConversation: true, resume: { ...executionPolicy, config: tools.config(ordinaryScope(thread.id)) },
          turn: { ...turnExecutionPolicy } };
      }
      if (!task && original.ownsThread(thread.id)) return original.runtimeOptions(thread);
      return taskConversationOptions({ thread, task, binding, registry, tools, instructions, museMessages });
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
    dispatchOrigin: id => {
      const task=kernel.get(id);
      if(task?.kind!=='delegation' || !task.parentTaskId)return null;
      const parent=kernel.get(task.parentTaskId);
      return parent?.kind==='external' && parent.runtime.threadId===task.source?.threadId ? parent.runtime : null;
    },
    cancelRelatedTasks: async (threadId, turnId) => {
      if (!threadId || !turnId) return;
      const roots = kernel.tasksForThread(threadId).filter(task => task.runtime.turnId === turnId).map(task => task.id);
      if (!roots.length) return;
      const children = kernel.descendants(roots, false);
      await Promise.all(roots.map(id => kernel.cancel(id, { suppressContinuation: true, nativeAlreadyInterrupted: true })));
      await Promise.all(children.filter(task => !terminalStates.has(task.state))
        .map(task => kernel.cancel(task.id, { suppressContinuation: true })));
    },
    tasks: publicTasks, onTaskCommit: kernel.onTaskCommit, deliveries: kernel.deliveries, cancelTask: kernel.cancel, reconcileTask: kernel.reconcile, retryDelivery: kernel.retryDelivery,
    ...attribution,
    providerForThread: threadId => (belongs({ id: threadId }) || visibleProviderTasks(threadId)[0])?.runtime.modelProviderId,
    registerTaskProvider: (id, provider) => taskProviders.set(id, provider),
    releaseHold: kernel.releaseHold, releaseTurns: kernel.releaseTurns,
    pauseRelease: kernel.pauseRelease, resumeRelease: kernel.resumeRelease,
    releaseBlocked: () => original.hasPendingWork() || kernel.releaseBlocked(),
    hasPendingWork: () => original.hasPendingWork() || kernel.hasPendingWork(),
    close: async () => { closing = true; await kernel.close(); await reports.close(); await tools.close(); await original.close(); },
  };
}
