import { reportSender } from '../execution/message-sender.mjs';
import { executionPolicy, turnExecutionPolicy } from "../execution/execution-policy.mjs";
import { conversationPrompt, workerInstructions } from '../conversations/conversation-prompt.mjs';
import { readJsonFile, createJsonWriter } from '../persistence/json-file.mjs';
import { finalModelError } from '../models/model-execution-records.mjs';

const active = task => ['starting', 'running'].includes(task.state);

export async function createBackgroundTaskService({ stateFile, registry, modelProviders, queue, execution, runtimeMcp, projectIdentity, broadcast = () => {} }) {
  // The kernel owns all new dispatch. Preserve existing threads and their receipts.
  const { tasks = [] } = await readJsonFile(stateFile, {}) || {};
  if (!Array.isArray(tasks)) throw new Error('后台任务记录格式错误');
  const byThread = new Map(tasks.filter(task => task.threadId).map(task => [task.threadId, task]));
  const recordFailure = (task, error, turnId) => modelProviders.executionRecords?.fail({
    ...task, ...modelProviders.channelContext?.(task.modelProviderId), taskId: task.id, submissionId: `task-${task.id}`, turnId,
  }, error).reason;
  let events = Promise.resolve();
  const writer = createJsonWriter(stateFile, () => ({ version: 1, tasks }), { space: 0, trailingNewline: false, mode: 0o600 });
  const persist = writer.persist;
  const find = threadId => byThread.get(threadId);
  const publicTask = task => ({ id: task.id, title: task.title, state: task.state, threadId: task.threadId,
    conversationId: task.conversationId, error: task.error || '', updatedAt: task.updatedAt,
    result: task.result || '', notifications: (task.notifications || []).map(({ id, state, error }) => ({ id, state, error })) });
  const publish = task => {
    task.updatedAt = new Date().toISOString();
    broadcast({ type: 'sessions_changed', threadId: task.threadId });
  };
  const notify = async (task, id, text) => {
    if (task.notifications.some(item => item.id === id)) return;
    const notice = { id, state: 'dispatching' };
    task.notifications.push(notice);
    await persist(); // Never replay an ambiguous submission after a crash.
    try {
      await queue.enqueue({ messageSender:reportSender({...task, employeeName:registry.get(task.employeeId)?.name}, 'notification'), threadId: task.parentThreadId, submissionId: id, stableDispatchId: id,
        text: `Negus 后台任务通知（已有任务，请勿重新委派）\n任务：${task.title}\n任务编号：${task.id}\n任务链接：/?agent=${task.employeeId}&thread=${task.threadId}&conversation=${task.conversationId}\n${text.length > 26000 ? text.slice(0, 26000) + "\n（通知过长，完整内容请读取任务对话）" : text}\n请在主对话简洁反馈；结果属于下属报告，区分证据与未验证声明。` });
      notice.state = 'queued';
    } catch (error) { notice.state = 'failed'; notice.error = error.message; }
    await persist();
  };
  const runtimeOptions = thread => {
    const task = find(thread.id);
    if (!task) return null;
    const config = runtimeMcp?.config('legacy-background:' + thread.id, () => {
      const current = find(thread.id);
      if (!current || current.id !== task.id) return;
      const employee = registry.require(current.employeeId);
      return { actor: employee.name, nativeTools: true, taskId: current.id, threadIds: [thread.id] };
    });
    return {
      reloadToolsWhenIdle: Boolean(config),
      resume: { ...executionPolicy, developerInstructions: conversationPrompt(workerInstructions), ...(config && { config }) },
      turn: { cwd: registry.require(task.employeeId).projectRoot, ...turnExecutionPolicy,
        developerInstructions: conversationPrompt(workerInstructions),
        ...(task.reasoningEffort ? { effort: task.reasoningEffort } : {}) },
    };
  };
  const handleEvent = async ({ method, params = {} }) => {
    const task = find(params.threadId);
    if (!task) return;
    if (finalModelError(method, params)) {
      const turnId = params.turn?.id || params.turnId;
      if (!active(task) || task.turnId !== turnId) return;
      method = 'turn/completed';
      params = { ...params, turn: { id: turnId, status: 'failed', error: params.error } };
    }
    if (method === 'task/health') {
      if (!active(task)) return;
      const ended = params.phase === 'authoritative' && params.status?.type === 'idle';
      // recovered/exited: the app-server process that ran the turn is gone.
      if (!ended && !['recovered', 'failed', 'exited'].includes(params.phase)) return;
      method = 'turn/completed';
      params.turn = { id: task.turnId,
        status: ended && params.finalAnswerCompleted ? 'completed' : params.phase === 'failed' ? 'failed' : 'interrupted',
        error: params.phase === 'failed' ? { message: String(params.error?.message || params.error || '运行连接恢复失败') }
          : params.phase === 'exited' ? { message: 'Codex 进程已退出' } : null };
    }
    if (method === 'turn/started') {
      task.state = 'running'; task.error = ''; task.turnId = params.turn?.id || params.turnId;
      task.result = ''; publish(task); await persist();
    }
    if (method === 'item/completed') {
      if (task.turnId && params.turnId && task.turnId !== params.turnId) return;
      const item = params.item;
      if (item?.type === 'agentMessage' && (!item.phase || item.phase === 'final_answer')) {
        task.result = String(item.text || ''); await persist();
      }
      if (item?.type === 'userMessage' && item.id && !task.seenUserItems.includes(item.id)) {
        task.seenUserItems.push(item.id);
        const text = (item.content || []).filter(part => part.type === 'text').map(part => part.text).join('\n');
        if (!task.initialInputSeen && text === task.instructions) task.initialInputSeen = true;
        else await notify(task, `task-${task.id}-user-${item.id}`, `用户直接补充了任务要求：\n${text}`);
        await persist();
      }
    }
    if (method === 'turn/completed') {
      if (!active(task)) return;
      const turnId = params.turn?.id || params.turnId;
      if (task.turnId && turnId && task.turnId !== turnId) return;
      task.state = params.turn?.status === 'completed' ? 'completed' : params.turn?.status === 'interrupted' ? 'interrupted' : 'failed';
      task.error = params.turn?.error?.message || '';
      if (task.state === 'failed' && task.modelProviderId)
        task.error = recordFailure(task, params.turn?.error, turnId) || task.error;
      if (task.state === 'completed' && !task.result) { task.state = 'failed'; task.error = '任务结束但未取得最终结果'; }
      publish(task); await persist();
      await notify(task, `task-${task.id}-terminal-${turnId}`, `状态：${task.state}\n${task.error || task.result}`);
    }
  };
  const onProtocolMessage = event => {
    if ((!['turn/started', 'item/completed', 'turn/completed', 'task/health'].includes(event.method) &&
      !finalModelError(event.method, event.params)) || !find(event.params?.threadId)) return Promise.resolve();
    events = events.catch(() => {}).then(() => handleEvent(event));
    return events;
  };
  let recovered = false;
  for (const task of tasks) {
    task.notifications ??= [];
    task.seenUserItems ??= [];
    if (active(task)) { recovered = true; task.state = 'interrupted'; task.error = '服务重启，执行状态待核对；未自动重复启动'; }
    for (const notice of task.notifications) if (notice.state === 'dispatching') {
      recovered = true;
      notice.state = 'failed'; notice.error = '服务重启，通知投递状态待核对；未自动重发';
    }
  }
  if (recovered) await persist();
  const actorFor = (threadId, submissionId) => {
    if (!submissionId) return null;
    const task = tasks.find(item => (item.threadId === threadId && submissionId === `task-${item.id}`)
      || (item.parentThreadId === threadId && item.notifications.some(notice => notice.id === submissionId)));
    if (!task) return null;
    const employee = registry.require(task.employeeId);
    return { id: employee.id, name: employee.name };
  };
  return { onProtocolMessage, runtimeOptions, actorFor,
    onHealthState: event => onProtocolMessage({ method: 'task/health', params: { ...event } }),
    ownsThread: threadId => Boolean(find(threadId)),
    list: employeeId => tasks.filter(task => !employeeId || task.employeeId === employeeId).map(publicTask),
    directoryEntries: employeeId => tasks.filter(task => (!employeeId || task.employeeId === employeeId) && task.threadId).map(task => ({
      employeeId: task.employeeId,
      id: task.threadId, threadId: task.threadId, conversationId: task.conversationId, title: task.title,
      lastActivityAt: task.updatedAt, status: { ...execution.getStatus(task.threadId),
        ...(active(task) ? {} : { active: false, phase: task.state,
          label: ({ completed: '已完成', failed: '执行失败', interrupted: '已中断' })[task.state], detail: task.error || '' }) },
    })),
    hasPendingWork: () => tasks.some(active),
    close: async () => {
      await events;
      await writer.close();
    },
  };
}
