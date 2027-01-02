import { z } from 'zod';
import { isReasoningEffort } from '../models/reasoning-efforts.mjs';
import { assistantSource, projectThread } from './project-data.mjs';
import { deliveryDetails, runTaskAction } from '../tasks/task-routes.mjs';
import { taskChatUrl } from '../conversations/links.mjs';
import { taskModelSettings } from '../tasks/task-startup.mjs';

export async function inheritedSettings(deps, ctx, input, sourceThread, projects = []) {
  if (!input.inheritModel || input.model || input.modelProviderId) return {};
  const source = ctx.taskId && deps.tasks?.taskTarget?.(ctx.taskId)?.task;
  const thread = ctx.dotOrigin || ctx.threadIds?.at(-1) || sourceThread;
  let route = source && taskModelSettings(source);
  if ((!route?.model || !route.modelProviderId) && thread) {
    const employee = ctx.dotAgent || projects.find(p => p.mainThreadId === thread)?.employeeId;
    const selection = employee ? await deps.employeeRuntime.getModelSelection(employee)
      : await deps.conversations.getModelSelection(thread);
    route = selection?.current;
  }
  if (!route?.model || !route.modelProviderId) throw Object.assign(Error('缺少来源对话的执行模型，请指定 model 和 modelProviderId'), { statusCode: 400, publicWorkError: true });
  return route;
}

export function registerTaskCommands({
  deps, register, records, select, id, employees, write, request, resolveTask, services, workError,
}) {
  const { tasks } = deps;
  const settings = {
    model: id.optional(), modelProviderId: id.optional(),
    effort: z.string().refine(isReasoningEffort).optional(),
  };
  const brief = z.string().trim().min(1).max(16000);
  const assignment = { ...settings, inheritModel: z.boolean().optional(), brief, title: z.string().trim().min(1).max(120).optional(),
    acceptance: z.string().trim().min(1).max(4000).optional() };
  function employeeTask(p, taskId) {
    const { task, service } = resolveTask(p, taskId);
    if (service !== tasks) throw workError('请选择员工任务');
    return task;
  }
  const assign = action => async (a, p, projects, ctx) => {
    const followup = action === 'task_followup';
    const repair = action === 'repair_task_create';
    const parentId = followup ? a.task : a.parent;
    const parent = parentId && employeeTask(p, parentId);
    if (followup && deps.conversations.isDeleted?.(parent.runtime?.threadId)) throw workError('任务对话已删除');
    const origin = { ...assistantSource(p, ctx), action, repair: repair || Boolean(parent?.source?.repair) };
    if (repair) origin.apply = a.apply;
    else if (parent?.source?.apply) origin.apply = true;
    let agentId = followup ? parent.agentId : a.employee?.trim() || p.employeeId;
    if (agentId && !employees(p, projects).has(agentId)) {
      const matches = projects.filter(v => v.employeeId && [v.name, v.projectId, 'employee-' + v.employeeId].includes(agentId));
      if (matches.length !== 1) throw Object.assign(Error('请从 employee_list 选择唯一的 employeeId。'), { auditReason: 'employee_invalid', publicWorkError: true, statusCode: 400 });
      agentId = matches[0].employeeId;
    }
    const validSource = threadId => {
      const row = projects.map(project => projectThread(project, threadId)).find(Boolean);
      return row && !row.archived;
    };
    if (a.source && !validSource(a.source))
      throw Object.assign(Error('source 需要有效且未归档的对话 threadId。独立派工可省略 source。'), { auditReason: 'source_invalid', publicWorkError: true, statusCode: 400 });
    const parentThreadId = parent?.source?.threadId;
    // A server-issued lease can precede the project directory entry for a fresh conversation.
    const bound = ctx.runtime && (ctx.dotOrigin || ctx.threadIds?.at(-1));
    if (ctx.runtime && (!bound || bound.startsWith('pending:')))
      throw workError('来源对话仍在初始化，请在原对话重试');
    const threadId = a.source || bound || ctx.threadIds?.find(validSource)
      || (validSource(parentThreadId) ? parentThreadId : undefined);
    if (threadId) origin.threadId = threadId;
    if (ctx.taskId) origin.sourceTaskId = ctx.taskId;
    const title = a.title || parent?.title || (a.brief || a.text).slice(0, 120);
    const instructions = [
      a.brief || a.text, a.acceptance && '验收要求：' + a.acceptance,
      repair && (a.apply ? '在当前项目完成修复，汇报实际修改和检查结果。'
        : '请根据所附原文给出供本人审阅的修改建议和统一 diff。只能提供建议和待执行检查；缺少源码时列出缺失的文件。'),
      a.sourceText && '待分析源码：\n' + a.sourceText,
    ].filter(Boolean).join('\n');
    const inherited = followup ? taskModelSettings(parent) : await inheritedSettings(deps, ctx, a, threadId, projects);
    const task = await tasks.createAssistantTask({
      source: origin, agentId, requestId: request(p, ctx, action), parentTaskId: parentId, followup,
      waitForResult: a.waitForResult,
      title, instructions, model: a.model || inherited.model || '',
      modelProviderId: a.modelProviderId || inherited.modelProviderId || '',
      reasoningEffort: a.effort || inherited.reasoningEffort || '',
    });
    const { startup } = task;
    return {
      ...(repair && { applyRequested:origin.apply }),
      task: { ...select(task, ['id','state','agentId','agentName','title','parentTaskId','result']), actor: origin.actor,
        threadId: startup.threadId, url: taskChatUrl(task) },
      startup: select(startup, ['state','confirmed','message','threadId','turnId','model','modelProviderId','reasoningEffort','error']),
      route: select(task.taskRouting, ['requestedModel','requestedProviderId','selectedProviderId','selectedProviderName','selectedModel','reason']),
    };
  };
  write('task_create', '按项目派发后台任务，可指定员工和来源对话。按 task_get 读取执行过程、结果与回传状态。',
    { ...assignment, employee: id.optional(), source: id.optional().describe('可省略。填写未归档的来源对话 threadId。') }, assign('task_create'));
  write('repair_task_create', '委托后台员工修复项目。默认返回建议和待审差异，apply=true 时在项目执行修改。',
    { ...assignment, employee: id.optional(), apply:z.boolean().optional(), sourceText: z.string().max(64000).optional() }, assign('repair_task_create'));
  write('task_delegate', '为指定任务委派员工处理子项，保留原任务与执行人。',
    { ...assignment, parent: id, employee: id }, assign('task_delegate'));
  write('task_followup', '在指定任务上追加要求，复用执行人与模型，按原任务顺序执行。',
    { ...settings, task: id, text: brief }, assign('task_followup'));
  write('task_report', '向指定任务提交实名阶段记录。',
    { task: id, text: brief, artifacts: z.array(id).max(20).optional() }, async (a, p, _, ctx) => {
      const task = employeeTask(p, a.task);
      if (a.artifacts?.length) {
        const available = new Set(records(p).map(record => record.id));
        if (a.artifacts.some(id => !available.has(id))) throw workError('请传 artifact_list 中的成果编号，文件编号请先通过 artifact_record 登记');
      }
      const report = await tasks.recordAssistantProgress(task.id, {
        id: request(p, ctx, 'task_report'), text: a.text, phase: 'external', actor: assistantSource(p, ctx).actor,
        artifactIds: a.artifacts,
      });
      return { report };
    });
  register('task_progress_list', '分页读取阶段记录和署名。', {
    task: id, cursor: z.int().nonnegative().default(0), limit: z.int().min(1).max(100).default(50),
  }, async (a, p) => {
    const progress = resolveTask(p, a.task).task.progress || [];
    const end = a.cursor + a.limit;
    return { reports: progress.slice(a.cursor, end).map(r => select(r, ['id','text','actor','phase','createdAt','artifactIds'])),
      next: end < progress.length ? end : null };
  });
  write('task_register', '按任务账本核对并补登记已有的助手后台线程。',
    { thread: id, providerRef: id, expectedProviderId: id.nullable().default(null) }, async (a, p) => {
      const ledger = services(p).find(row => row.service === tasks);
      const matching = ledger ? tasks.tasks().filter(t => t.background && t.runtime?.threadId === a.thread
        && (t.kind === 'delegation' || t.kind === 'assistant') && ledger.allows(t)) : [];
      if (!matching.length) throw workError('请用 task_get 读取本项目后台委派任务的执行线程编号');
      if (!matching.some(t => t.runtime.modelProviderId && t.runtime.modelProviderId === a.providerRef))
        throw workError('providerRef 须与 task_get 返回的执行渠道 providerRef 一致');
      const result = await tasks.registerExistingBackground({
        threadId: a.thread, providerId: a.providerRef, expectedProviderId: a.expectedProviderId,
      });
      return select(result, ['threadId','title','createdBy','modelProviderId']);
    });
  write('task_reconcile', '按已登记的真实执行编号重新核对任务状态。', { task: id }, async (a, p, _, ctx) => {
    const target = resolveTask(p, a.task);
    await runTaskAction(tasks, target, a.task, 'reconcile');
    return { task: select(target.service.taskById(a.task), ['id','state']) };
  });
  write('task_redeliver', '对已失败的结果重试原处投递，不重跑任务。', { task: id }, async (a, p, _, ctx) => {
    const target = resolveTask(p, a.task);
    const { service } = target;
    const receipt = () => service.deliveries().find(d => d.taskId === a.task);
    await runTaskAction(tasks, target, a.task, 'retry-delivery');
    return { delivery: select(deliveryDetails(receipt()), ['id','taskId','state','attempts','target','threadId','projectId','eventId']) };
  });
  register('task_stop', '按目标项目和任务编号停止任务。用 task_get 查看最终状态。', { task: id }, async (a, p, _, ctx) => {
    const target = resolveTask(p, a.task);
    const task = await runTaskAction(tasks, target, a.task, 'stop', assistantSource(p, ctx).actor);
    return { task: select(task, ['id','state','cancelRequested','stoppedBy']) };
  }, false, true, {requestId:id.optional()});
  return assign;
}
