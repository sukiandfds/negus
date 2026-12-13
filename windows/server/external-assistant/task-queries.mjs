import { taskChatUrl, groupUrl } from '../conversations/links.mjs';
import { tasksWithDelivery } from '../tasks/task-routes.mjs';
import { taskThreadIds } from '../status-panel/resources.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';

const taskFields = ['id','title','state','agentId','agentName','employeeId','createdAt','updatedAt',
  'startedAt','completedAt','parentTaskId','result','error','artifactIds'];

export function registerTaskQueries({ deps, register, select, id, threadFields, services }) {
  function* taskRows(project, detailId) {
    // An assignee can see a legacy task in the ledger without inheriting its files.
    for (const { service, allows, roomId } of services(project, true)) {
      const room = roomId ? deps.roomDirectory.require(roomId) : undefined;
      for (const task of tasksWithDelivery(service, room)) {
        if (!allows(task)) continue;
        const row = select(task, taskFields);
        const receipt = task.delivery;
        const failure = deps.modelProviders?.executionRecords?.task(task.id);
        const source = task.source || {};
        row.threadId = task.runtime?.threadId || task.threadId;
        row.turnId = task.runtime?.turnId;
        if (source.threadId) row.sourceThreadId = source.threadId;
        if (source.actor) row.actor = select(source.actor, ['id','name']);
        if (source.messageId) row.messageId = source.messageId;
        if (source.callId) row.callId = source.callId;
        if (roomId) {
          row.roomId = roomId;
          row.url = groupUrl(roomId);
        } else {
          row.url = taskChatUrl(task);
          if (task.id === detailId) row.brief = task.instructions;
        }
        if (receipt) row.delivery = select(receipt, ['id','state','attempts','error']);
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

  register('task_list', '读取项目任务，可按来源或执行对话、群、消息或任务编号筛选。', {
    thread: id.optional(), room: id.optional(), message: id.optional(), task: id.optional(),
    cursor: z.int().nonnegative().default(0), limit: z.int().min(1).max(100).optional(),
  }, async (a, p) => {
    const tasks = [];
    let skipped = 0;
    for (const row of taskRows(p)) {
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
  register('task_get', '按编号读取任务、投递状态、当前工作过程与子任务', { task: id }, async (a, p) => {
    const rows = [...taskRows(p, a.task)];
    const task = rows.find(t => t.id === a.task);
    if (!task) throw denied();
    const status = task.turnId && task.threadId && deps.execution?.getStatus(task.threadId);
    const children = rows.filter(t => t.parentTaskId === task.id).map(t => select(t, ['id','title','state']));
    const nativeSubagents = task.threadId ? p.conversations
      .filter(c => c.nativeSubagent && c.parentThreadId === task.threadId)
      .map(c => select(c, [...threadFields,'status'])) : [];
    return { task, children, nativeSubagents, ...(status && status.turnId === task.turnId
      && { progress: select(status, ['phase','label','detail','activities','startedAt','updatedAt']) }) };
  });
}
