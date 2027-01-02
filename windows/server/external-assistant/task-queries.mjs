import { tasksWithDelivery } from '../tasks/task-routes.mjs';
import { taskThreadIds } from '../status-panel/resources.mjs';
import { z } from 'zod';
import { chatUrl } from '../conversations/links.mjs';

const taskFields = ['id','title','state','agentId','agentName','employeeId','createdAt','updatedAt',
  'startup','startedAt','completedAt','parentTaskId','result','error','artifactIds','stoppedBy'];

export function registerTaskQueries({ deps, register, select, id, threadFields, services, workError }) {
  function* taskRows(project, detailId, includeBrief = false, excludeRooms = false) {
    for (const { service, allows, roomId } of services(project)) {
      if (excludeRooms && roomId) continue;
      const room = roomId ? deps.roomDirectory.require(roomId) : undefined;
      for (const task of tasksWithDelivery(service, room)) {
        if (excludeRooms && task.source?.roomId) continue;
        if (detailId && task.id !== detailId && task.parentTaskId !== detailId) continue;
        if (!allows(task)) continue;
        const row = select(task, taskFields);
        const receipt = task.delivery;
        const failure = deps.modelProviders?.executionRecords?.task(task.id);
        const source = task.source || {};
        row.threadId = task.runtime?.threadId || task.threadId;
        row.turnId = task.runtime?.turnId;
        if (task.id === detailId) row.providerRef = task.runtime?.modelProviderId;
        if (task.id === detailId && source.apply) row.applyRequested = true;
        if (source.threadId) row.sourceThreadId = source.threadId;
        if (source.actor) row.actor = select(source.actor, ['id','name']);
        if (source.messageId) row.messageId = source.messageId;
        if (source.callId) row.callId = source.callId;
        row.url = task.url;
        if (roomId) row.roomId = roomId;
        else {
          if (task.id === detailId || includeBrief) row.brief = task.instructions;
          const latest = task.progress?.at(-1);
          if (latest) row.latestProgress = select(latest, ['text','phase','createdAt']);
          if (source.threadId && !source.roomId) row.sourceUrl = chatUrl({
            threadId:source.threadId, agentId:source.agentId, conversationId:source.conversationId,
          });
        }
        if (receipt) row.delivery = select(receipt, ['id','state','attempts','error','target','threadId','projectId','eventId']);
        if (task.taskRouting) row.route = select(task.taskRouting, ['selectedModel','selectedProviderId','selectedProviderName','reason']);
        if (failure) {
          row.failure = select(failure, ['code','model','modelProviderId','billingChannelId','turnId','submissionId','reason']);
          if (task.state === 'failed') row.error = failure.reason;
        }
        if (task.id === detailId) row.steps = (task.progress || []).map(step =>
          select(step, ['id','text','phase','actor','createdAt','artifactIds']));
        yield row;
      }
    }
    for (const task of deps.legacyTaskLedger?.tasks?.(project.projectId) || []) {
      yield { ...select(task, [...taskFields,'threadId','actor','callId']), title: task.text.slice(0, 120) };
    }
  }

  register('task_list', '只读项目任务；thread筛来源或执行对话，也可筛群、消息、任务编号。delivery回传，url原链。齐即答，缺详情按编号查task_get。', {
    thread: id.optional(), room: id.optional(), message: id.optional(), task: id.optional(),
    includeBrief: z.boolean().optional(), excludeRooms: z.boolean().optional(),
    cursor: z.int().nonnegative().default(0), limit: z.int().min(1).max(100).optional(),
  }, async (a, p) => {
    const tasks = [];
    let skipped = 0;
    for (const row of taskRows(p, undefined, a.includeBrief, a.excludeRooms)) {
      if (a.thread && !taskThreadIds(row.sourceThreadId, row.threadId).includes(a.thread)) continue;
      if (a.room && row.roomId !== a.room) continue;
      if (a.message && row.messageId !== a.message) continue;
      if (a.task && row.id !== a.task) continue;
      if (skipped++ < a.cursor) continue;
      if (tasks.length === a.limit) return { tasks, next: a.cursor + tasks.length };
      tasks.push(row);
    }
    return { tasks, next: null };
  });
  function taskDetail(project, taskId) {
    const rows = [...taskRows(project, taskId)];
    const row = rows.find(item => item.id === taskId);
    if (!row) throw workError('当前项目中找不到该任务，请用 task_list 核对任务编号。');
    const { applyRequested = false, ...task } = row;
    return { task, rows, applyRequested };
  }

  register('repair_diff', '读取项目任务的结果、执行状态、错误和是否请求实际修改。', { task: id }, async (a, p) => {
    const { task, applyRequested } = taskDetail(p, a.task);
    return { task: task.id, state: task.state, proposal: task.result || '', applyRequested, error: task.error };
  });
  register('task_get', '已知项目和编号，一次查执行状态、结果、错误、回传、原链接、进度；齐即答。', { task: id }, async (a, p) => {
    const { task, rows } = taskDetail(p, a.task);
    if (task.threadId && task.providerRef && deps.conversations?.getRecordedProviderForThread)
      task.expectedProviderId = await deps.conversations.getRecordedProviderForThread(task.threadId);
    const status = task.turnId && task.threadId && deps.execution?.getStatus(task.threadId);
    const children = rows.filter(t => t.parentTaskId === task.id).map(t => select(t, ['id','title','state']));
    const nativeSubagents = task.threadId ? p.conversations
      .filter(c => c.nativeSubagent && c.parentThreadId === task.threadId)
      .map(c => select(c, [...threadFields,'status'])) : [];
    return { task, children, nativeSubagents, ...(status && status.turnId === task.turnId
      && { progress: select(status, ['phase','label','detail','activities','startedAt','updatedAt']) }) };
  });
  return { taskRows };
}
