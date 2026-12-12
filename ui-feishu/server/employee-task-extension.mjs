import { backgroundChecks, checkWindow } from '../../windows/server/status-panel/task-check.mjs';
import { registerTaskThread, taskThreadOptions } from "../kernel/task-thread.mjs";
import { startConversationThread, resumeConversationThread } from "../../windows/server/execution/protocol.mjs";
import { containsSubmittedInput } from "../../windows/server/message-identity.mjs";
import { taskStartupReceipt } from "../kernel/task-startup.mjs";
import { backgroundTaskRoute, routeForTask } from '../../windows/server/background-tasks/model-policy.mjs';
import path from 'node:path';
import { releaseResult } from './task-release-result.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { createTaskKernel, terminalStates } from '../kernel/task-kernel.mjs';
import { createNativeTaskRuntime } from '../kernel/native-task-runtime.mjs';
import { createTaskTools } from '../kernel/task-tools.mjs';
import { conversationPrompt, workerInstructions as backgroundInstructions } from '../../windows/server/conversation-prompt.mjs';
import { backgroundToolConfig, executionPolicy, turnExecutionPolicy } from './execution-policy.mjs';
import { followupTask } from './task-followup.mjs';
import { createNativeSubagentResolver } from '../../windows/server/native-subagent-source.mjs';

const blockedMessage = '来源对话已停止或暂停，结果尚未送达；可点击重新发送结果';
const systemInterrupted = task => task?.state === 'interrupted' && !task.cancelRequested && (
  task.interruptionReason === 'serviceRestart' || /^(?:重启后原执行会话未加载，任务未自动重复启动|重启后未找到原执行，任务未自动重复启动|服务重启时)/u.test(task.error || ''));

// Adapts the same kernel to employee conversations and existing task conversations.
export async function extendEmployeeTasks(original, { stateRoot, registry, modelProviders, appServerClient,
  releaseDirectory, bindings, execution, queue, conversations, registerSession, providerForThread = async () => null, broadcast = () => {} }) {
  let kernel;
  let closing = false;
  const taskProviders = new Map();
  const nativeResolver = createNativeSubagentResolver({ registry, employeeConversations: bindings });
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
      source = kernel.list().find(task => task.kind === 'external' && task.runtime.threadId === threadId && task.runtime.turnId === status.turnId)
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
      source = kernel.list().find(task => task.runtime.threadId === threadId && task.runtime.turnId === status.turnId)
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
    const selection = await routeForTask(modelProviders, null, input, kernel.list());
    const reasoningEffort = input.reasoningEffort || selection?.reasoningEffort || '';
    const conversationId = `handoff-${createHash('sha256').update(`${source.id}:${input.requestId}`).digest('hex').slice(0,32)}`;
    const handoff = { requestId: input.requestId, agentId, background, title: input.title, instructions: input.instructions,
      ...(selection ? { modelProviderId: selection.modelProviderId, model: selection.model,
        ...(selection.taskRouting ? { taskRouting: selection.taskRouting } : {}) } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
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
  const runtime = createNativeTaskRuntime({ log, modelProviders, resolve: async (task, controls, { recovering }) => {
    const agentless = task.source?.kind === 'conversation' && !task.agentId;
    let employee = agentless ? { id: '', name: task.source.actor?.name || 'Negus 助手', projectRoot: task.source.cwd || '',
      modelProviderId: task.source.providerId, model: '', reasoningEffort: '' } : registry.require(task.agentId);
    if (!['external', 'followup'].includes(task.kind)) employee = { ...employee, ...(task.modelProviderId
      ? { ...modelProviders.resolveRoute({ modelProviderId: task.modelProviderId, model: task.model }), reasoningEffort: task.reasoningEffort || '' }
      : task.runtime.modelProviderId
        ? { modelProviderId: task.runtime.modelProviderId, model: task.runtime.model || employee.model, reasoningEffort: task.runtime.reasoningEffort ?? employee.reasoningEffort }
        : await backgroundTaskRoute(modelProviders)),
      ...(task.reasoningEffort ? { reasoningEffort: task.reasoningEffort } : {}) };
    if (task.resume) employee = { ...employee, model: task.runtime.model, reasoningEffort: task.runtime.reasoningEffort };
    const observed = ['external', 'followup'].includes(task.kind);
    const related = observed && kernel?.list().find(candidate => candidate.runtime.threadId === task.runtime.threadId && candidate.runtime.modelProviderId);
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
      providerForThread, registerSession, bindings: agentless ? null : bindings });
    const taskInstructions = agentless
      ? conversationPrompt('', backgroundInstructions)
      : instructions(employee, task);
    const panelTask = agentless && task.background;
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
    if (threadId) {
      try {
        await register();
        await resumeConversationThread(client, { ...options, threadId });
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
    return { client, threadId, modelExecution, ...watch,
      ...(monitor ? { startFields: () => ({ panelCheck: { next: Date.now() + checkWindow } }) } : {}),
      input: [{ type: 'text', text: task.instructions, text_elements: [] }],
      turnOptions: { cwd: employee.projectRoot, ...turnExecutionPolicy, developerInstructions: taskInstructions,
        clientUserMessageId: task.id, ...(employee.reasoningEffort ? { effort: employee.reasoningEffort } : {}) } };
  } });
  const belongs = thread => kernel?.list().find(task => task.kind !== 'external' && task.runtime.threadId === thread.id);
  const publicTasks = () => kernel.list().filter(task => task.kind !== 'external').map(task => ({ ...task,
    employeeId: task.agentId || '', threadId: task.runtime.threadId || '',
    agentName: task.agentId ? registry.require(task.agentId).name
      : sourceActor(task.runtime.modelProviderId || task.modelProviderId, task.runtime.model || task.model).name }));
  const conversationTasks = () => [...publicTasks(), ...[...taskProviders.values()].flatMap(provider => provider.tasks()
    .filter(task => task.conversationId !== task.source?.roomId)
    .map(task => ({ ...task, threadId: task.runtime.threadId || '' })))];
  const sourceActorFor = (threadId, submissionId) => {
    if (!submissionId) return null;
    const tasks = [...kernel.list(), ...[...taskProviders.values()].flatMap(provider => provider.tasks())];
    for (const task of tasks) {
      if (task.runtime?.threadId !== threadId) continue;
      const actor = task.inputs?.find(input => input.submissionId === submissionId)?.actor;
      if (actor?.id && actor.name) return { authorId: actor.id, authorName: actor.name, displaySourceAgentId: actor.id };
    }
    const actor = original.actorFor?.(threadId, submissionId);
    return actor?.id && actor.name ? { authorId: actor.id, authorName: actor.name, displaySourceAgentId: actor.id } : null;
  };
  const nativeSourceFor = async (threadId, session = null) => {
    let child = session;
    if (child?.nativeSubagent !== true && conversations?.findSession) {
      try {
        child = await conversations.findSession(threadId, 'all', { limit: 1 });
      } catch {
        child = null;
      }
    }
    if (!child?.nativeSubagent || child.threadId !== threadId) return null;
    const owner = await nativeResolver.resolve(child, {
      findSession: (parentThreadId, source, options) => conversations.findSession(parentThreadId, source, options),
    });
    return { child, owner };
  };
  const actorRevisionFor = async threadId => {
    const tasks = [...kernel.list(), ...[...taskProviders.values()].flatMap(provider => provider.tasks())];
    const inputs = tasks.filter(task => task.runtime?.threadId === threadId).flatMap(task => task.inputs || [])
      .filter(input => input.submissionId && input.actor?.id).map(input => [input.submissionId, input.actor.id, input.actor.name]);
    const native = await nativeSourceFor(threadId);
    const nativeIdentity = native
      ? {
          source: native.owner ? 'employee' : 'unknown',
          employeeId: native.owner?.employee?.id || '',
          employeeName: native.owner?.employee?.name || '',
          parentThreadId: native.child.parentThreadId || '',
        }
      : null;
    if (!inputs.length && !nativeIdentity) return '';
    return createHash('sha256').update(JSON.stringify({
      inputs: inputs.sort((a, b) => a[0].localeCompare(b[0])),
      nativeIdentity,
    })).digest('hex').slice(0, 16);
  };
  const decorateTaskSession = (threadId, session) => {
    if (!session) return session;
    const tasks = [...kernel.list(), ...[...taskProviders.values()].flatMap(provider => provider.tasks())];
    const inputs = new Map();
    for (const task of tasks) if (task.runtime?.threadId === threadId) {
      for (const input of task.inputs || []) if (input.submissionId && input.actor?.id) inputs.set(input.submissionId, input.actor);
    }
    const decorate = message => {
      const actor = message.role === 'user'
        ? inputs.get(message.submissionId) || original.actorFor?.(threadId, message.submissionId) : null;
      return actor ? { ...message, authorId: actor.id, authorName: actor.name, displaySourceAgentId: actor.id } : message;
    };
    return { ...session, ...(session.messages ? { messages: session.messages.map(decorate) } : {}),
      ...(session.upserts ? { upserts: session.upserts.map(decorate) } : {}) };
  };
  const decorateConversationSession = async (threadId, session) => {
    if (!session) return session;
    const native = await nativeSourceFor(threadId, session);
    if (!native) return decorateTaskSession(threadId, session);
    const identity = native.owner
      ? {
          authorId: native.owner.employee.id,
          authorName: native.owner.employee.name,
          displaySourceAgentId: native.owner.employee.id,
        }
      : {
          authorId: 'native-subagent:unknown',
          authorName: '来源待确认',
          displaySourceAgentId: 'native-subagent:unknown',
        };
    const completePrefix = session.hasMore !== true
      || (Number.isSafeInteger(session.messageCount) && session.messageCount === session.messages?.length);
    let decoratedFirstUser = false;
    const decorateNative = message => {
      if (!completePrefix || decoratedFirstUser || message?.role !== 'user') return message;
      decoratedFirstUser = true;
      return { ...message, ...identity };
    };
    return {
      ...session,
      nativeSubagent: true,
      parentThreadId: native.child.parentThreadId || null,
      ...(Array.isArray(session.messages) ? { messages: session.messages.map(decorateNative) } : {}),
      ...(Array.isArray(session.upserts) ? { upserts: session.upserts.map(decorateNative) } : {}),
    };
  };
  kernel = await createTaskKernel({ stateFile: path.join(stateRoot, 'tasks.json'), runtime, broadcast, log,
    recoverDelivery: (delivery, task, parent) => {
      if (delivery.error !== blockedMessage || task?.state !== 'completed' || !systemInterrupted(parent)) return false;
      const status = execution.getStatus(task.source?.threadId);
      return status.active || ['idle', 'completed'].includes(status.phase) || status.interruptionReason === 'serviceRestart';
    },
    validate: input => { if (input.source?.kind === 'conversation' && !input.agentId) {
      if (!input.source.threadId || !input.source.providerId || !input.source.actor?.id) throw Error('普通来源信息不完整');
    } else registry.require(input.agentId);
      if (input.kind === 'external' && (!input.runtime.threadId || !input.runtime.turnId)) throw Error('缺少来源执行信息'); },
    deliver: async ({ id, task, retryRequested }) => {
      if (task.kind === 'external' || (task.kind === 'followup' && !task.assistantFollowup)) return { nativeTurnId: task.runtime.turnId };
      tools.release(task.id);
      const source = task.source;
      if (!source?.threadId) throw Error('任务缺少来源对话');
      let release;
      if (releaseDirectory && task.state === 'completed') {
        while ((release = await releaseResult(task.id, releaseDirectory))?.pending && !closing) await new Promise(resolve => setTimeout(resolve, 500));
        if (closing) throw Error('服务关闭，结果投递将在下次启动时核对');
      }
      const registeredEmployee = source.kind === 'conversation' ? null : registry.require(source.agentId);
      const recordedSourceProvider = await providerForThread(source.threadId);
      const sourceEmployee = registeredEmployee
        ? { ...registeredEmployee, modelProviderId: recordedSourceProvider || registeredEmployee.modelProviderId,
          ...(recordedSourceProvider ? { model: '' } : {}) }
        : { modelProviderId: source.providerId, model: '' };
      const client = registeredEmployee?.mainThreadId === source.threadId
        ? await employeeSourceClient(registeredEmployee, source.threadId) : await clientFor(sourceEmployee);
      const marker = `[Negus任务结果 ${task.id}]`;
      const history = await client.request('thread/read', { threadId: source.threadId, includeTurns: true });
      const acknowledged = history.thread?.turns?.some(turn => turn.items?.some(item => item.type === 'userMessage' && JSON.stringify(item.content || []).includes(marker)));
      if (acknowledged) return { acknowledged: true, threadId: source.threadId };
      const parentTask = () => kernel.get(task.assistantFollowup?.sourceTaskId || task.parentTaskId);
      const sourceRestarted = () => {
        const status = execution.getStatus(source.threadId);
        return !parentTask()?.cancelRequested && !status.active && status.phase === 'interrupted' && status.interruptionReason === 'serviceRestart';
      };
      const sourceBlocked = (includeParent = true) => {
        const status = execution.getStatus(source.threadId);
        const parent = parentTask();
        return !status.active && !sourceRestarted() && ((includeParent && (parent?.cancelRequested || parent?.state === 'failed' || (parent?.state === 'interrupted' && !systemInterrupted(parent))))
          || ['failed', 'interrupted', 'systemError', 'waitingOnApproval', 'waitingOnUserInput'].includes(status.phase));
      };
      if (!retryRequested && sourceBlocked()) throw Error(blockedMessage);
      const resultSubmissionId = `result:${id}`;
      const reportSourceTaskId = task.assistantFollowup?.sourceTaskId || task.parentTaskId;
      if (reportSourceTaskId && kernel.get(reportSourceTaskId)) await kernel.recordInput(reportSourceTaskId, { requestId: resultSubmissionId,
        submissionId: resultSubmissionId, text: marker, actor: task.agentId
          ? { id: task.agentId, name: registry.require(task.agentId).name }
          : sourceActor(task.runtime.modelProviderId || task.modelProviderId, task.runtime.model || task.model, task.runtime.threadId) });
      let receipt = await queue.enqueue({ threadId: source.threadId, submissionId: id, stableDispatchId: resultSubmissionId,
        text: `${marker}\n任务：${task.title}\n状态：${task.state}\n${task.error || task.result || (task.state === 'interrupted' ? '任务已中断，未完成。' : '未产生文字结果')}\n${release?.text ? release.text + '\n' : ''}任务对话：/?thread=${task.runtime.threadId}${task.agentId ? `&agent=${task.agentId}` : ''}&conversation=${task.conversationId}\n这是已有任务的反馈，属于内部报告。先对照用户原始要求和验收证据核验；达到要求后简洁汇报实际结果。未达到要求或证据缺失、矛盾时，在原授权内继续处理或只补派缺项，不重复执行已验证工作，不重复创建相同任务；仅需用户决策时询问用户。` });
      if (retryRequested && receipt.state === 'failed') receipt = await queue.retry(source.threadId, receipt.id);
      if ((retryRequested && sourceBlocked(false)) || sourceRestarted()) {
        const queued = queue.list(source.threadId).find(item => item.submissionId === id);
        if (queued?.state === 'pending') receipt = await queue.sendNow(source.threadId, queued.id);
      }
      if (receipt.state === 'failed') throw Error(receipt.error || '来源对话的结果通知尚未发送');
      // Queue acceptance is not a delivery receipt. Wait until the native source history contains it.
      if (queue.list) {
        while (!closing) {
          const queued = queue.list(source.threadId).find(item => item.submissionId === id);
          if (queued?.state === 'failed') throw Error(queued.error || '结果通知发送失败');
          if (queued?.state === 'pending' && sourceBlocked(!retryRequested)) throw Error(blockedMessage);
          if (!queued) {
            const confirmed = await client.request('thread/read', { threadId: source.threadId, includeTurns: true });
            if (confirmed.thread?.turns?.some(turn => turn.items?.some(item => item.type === 'userMessage' && JSON.stringify(item.content || []).includes(marker)))) break;
            throw Error('尚未在来源对话中确认结果通知');
          }
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        if (closing) throw Error('服务关闭，结果投递将在下次启动时核对');
      }
      return { queueId: receipt.id, threadId: source.threadId };
    },
  });
  // FEAT-001: completed tasks stay in the directory and need their original conversation binding too.
  for (const task of kernel.list()) {
    if (!terminalStates.has(task.state) || ['external', 'followup'].includes(task.kind) || !task.runtime.threadId || !task.conversationId || !task.agentId
      || bindings.findByRuntimeSession?.('codex', task.runtime.threadId)?.conversationId === task.conversationId) continue;
    await bindings.bindRuntime({ conversationId: task.conversationId, agentId: task.agentId, runtimeKind: 'codex', runtimeSessionId: task.runtime.threadId, conversationKind: 'task', title: task.title });
  }
  return { ...original,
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
      const tracked = kernel.list();
      const known = tracked.find(task => task.runtime.threadId === threadId && task.kind !== 'external');
      if (!turnId || (binding?.conversationKind !== 'task' && !known) || (original.ownsThread(threadId) && !known)) return;
      const candidates = tracked.filter(task => task.runtime.threadId === threadId && task.kind !== 'followup');
      const directItems = [...(event.params?.turn?.items || []), event.params?.item].filter(Boolean);
      let userItems = directItems.filter(item => item.type === 'userMessage');
      if (!userItems.length && event.method === 'turn/completed') {
        const providerId = await providerForThread(threadId) || known?.runtime.modelProviderId;
        const client = await clientFor({ modelProviderId: providerId, model: '' });
        const history = await client.request('thread/read', { threadId, includeTurns: true });
        userItems = history.thread?.turns?.find(turn => turn.id === turnId)?.items?.filter(item => item.type === 'userMessage') || [];
      }
      const matched = candidates.flatMap(task => (task.inputs || []).flatMap(input => containsSubmittedInput(userItems, input.submissionId) ? [{ task, input }] : []))[0];
      const existing = tracked.find(task => task.kind === 'followup' && task.runtime.threadId === threadId && task.runtime.turnId === turnId);
      if (existing) {
        if (matched && !existing.assistantFollowup) {
          await kernel.attributeFollowup(existing.id, matched.task.id, matched.input.submissionId, matched.input.sourceTaskId);
        }
        return;
      }
      if (tracked.some(task => task.runtime.threadId === threadId && !terminalStates.has(task.state))) return;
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
      const task = belongs(thread) || [...taskProviders.values()].flatMap(provider => provider.tasks()).find(candidate => candidate.background && candidate.runtime?.threadId === thread.id);
      const binding = bindings.findByRuntimeSession?.('codex', thread.id);
      if (!task && binding?.conversationKind !== 'task') {
        const existing = original.runtimeOptions(thread);
        if (existing || original.ownsThread(thread.id) || registry.list().some(employee => employee.mainThreadId === thread.id)) return existing;
        return { ordinaryConversation: true, resume: { ...executionPolicy, config: tools.config(ordinaryScope(thread.id)) },
          turn: { ...turnExecutionPolicy } };
      }
      if (!task && original.ownsThread(thread.id)) return original.runtimeOptions(thread);
      if (task?.source?.kind === 'conversation' && !task.agentId) return { resume: { ...executionPolicy, developerInstructions: conversationPrompt('', backgroundInstructions), config: task.background ? backgroundToolConfig : tools.config(`conversation:${thread.id}`) },
        turn: { ...turnExecutionPolicy, developerInstructions: conversationPrompt('', backgroundInstructions) } };
      let employee = registry.require(task?.agentId || binding.agentId);
      if (task?.background) employee = { ...employee, reasoningEffort: task.reasoningEffort || task.runtime?.reasoningEffort || employee.reasoningEffort };
      return { resume: { ...executionPolicy, developerInstructions: instructions(employee, task), config: task?.background ? backgroundToolConfig : tools.config(`conversation:${thread.id}`) },
        turn: { cwd: employee.projectRoot, ...turnExecutionPolicy, developerInstructions: instructions(employee, task), ...(employee.reasoningEffort ? { effort: employee.reasoningEffort } : {}) } };
    },
    ownsThread: threadId => Boolean(belongs({ id: threadId })) || original.ownsThread(threadId)
      || bindings.findByRuntimeSession?.('codex', threadId)?.conversationKind === 'task',
    list: employeeId => [...original.list(employeeId), ...publicTasks().filter(task => !employeeId || task.agentId === employeeId)],
    directoryEntries: employeeId => [...original.directoryEntries(employeeId), ...conversationTasks().filter(task => (!employeeId || task.agentId === employeeId) && task.threadId && !task.archived).map(task => ({
      id: task.threadId, threadId: task.threadId, conversationId: task.conversationId, title: task.title, lastActivityAt: task.updatedAt,
      targetProjectId: task.source?.projectId || null,
      status: execution.getStatus(task.threadId).active ? execution.getStatus(task.threadId)
        : { ...execution.getStatus(task.threadId), active: !terminalStates.has(task.state), phase: task.state, label: task.state, detail: task.error || '' },
    }))],
    dispatchOrigin: id => {
      const task=kernel.get(id);
      if(task?.kind!=='delegation' || !task.parentTaskId)return null;
      const parent=kernel.get(task.parentTaskId);
      return parent?.kind==='external' && parent.runtime.threadId===task.source?.threadId ? parent.runtime : null;
    },
    cancelRelatedTasks: async (threadId, turnId) => {
      if (!threadId || !turnId) return;
      const tasks = kernel.list();
      const related = new Set(tasks.filter(task => task.runtime.threadId === threadId && task.runtime.turnId === turnId).map(task => task.id));
      const roots = new Set(related);
      for (let size = -1; size !== related.size;) {
        size = related.size;
        for (const task of tasks) if (related.has(task.parentTaskId)) related.add(task.id);
      }
      await Promise.all([...roots].map(id => kernel.cancel(id, { suppressContinuation: true, nativeAlreadyInterrupted: true })));
      await Promise.all(tasks.filter(task => related.has(task.id) && !roots.has(task.id) && !terminalStates.has(task.state))
        .map(task => kernel.cancel(task.id, { suppressContinuation: true })));
    },
    tasks: publicTasks, onTaskCommit: kernel.onTaskCommit, deliveries: kernel.deliveries, cancelTask: kernel.cancel, reconcileTask: kernel.reconcile, retryDelivery: kernel.retryDelivery,
    decorateTaskSession, decorateConversationSession, sourceActorFor, actorRevisionFor,
    providerForThread: threadId => conversationTasks().find(task => task.threadId === threadId)?.runtime.modelProviderId,
    registerTaskProvider: (id, provider) => taskProviders.set(id, provider),
    releaseHold: kernel.releaseHold, releaseTurns: kernel.releaseTurns,
    pauseRelease: kernel.pauseRelease, resumeRelease: kernel.resumeRelease,
    releaseBlocked: () => original.hasPendingWork() || kernel.releaseBlocked(),
    hasPendingWork: () => original.hasPendingWork() || kernel.hasPendingWork(),
    close: async () => { closing = true; await kernel.close(); await reports.close(); await tools.close(); await original.close(); },
  };
}
