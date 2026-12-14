import { createHash } from 'node:crypto';
import { actorName, denied, externalAccess } from '../external-assistant/access.mjs';
import { withProjectAccess } from '../execution/execution-policy.mjs';
import { bindTaskThread } from './task-thread.mjs';
import { routeForTask } from './model-policy.mjs';
import { taskStartupReceipt } from './task-startup.mjs';

export const assistantRequestId = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export function checkDispatchSource({ taskId }) {
  if (taskId) throw Object.assign(Error('后台执行者不得再次派工，请在原对话发起新任务'), {
    statusCode: 400, publicWorkError: true,
  });
}
const actorId = source => source.actor.id.slice('external:'.length);
export const checkAssistantGrant = (root, source) =>
  externalAccess(root).allows({ ...source, actor: actorId(source) });

export async function prepareAssistantTask(task, parent, { registry, bindings, projectIdentity, conversations }) {
  if (task.kind !== 'assistant') return;
  task.source.actor.name = actorName(actorId(task.source));
  if (task.source.action === 'task_followup' && parent?.runtime.threadId) {
    task.conversationId = parent.conversationId;
    task.runtime.threadId = parent.runtime.threadId;
    return;
  }
  const employee = task.agentId && registry.require(task.agentId);
  if (employee) task.agentName = employee.name;
  const cwd = projectIdentity.get(task.source.projectId)?.root;
  if (!cwd) throw Error('找不到任务所属的项目目录');
  const session = await withProjectAccess(cwd, () => conversations.createSession(task.model, cwd, task.modelProviderId, {
    managed: true, persistEmptyThread: true, title: task.title, reasoningEffort: task.reasoningEffort,
    createdBy: 'assistant', creatorName: task.source.actor.name,
  }), { writable: true });
  task.runtime.threadId = session.threadId;
  if (employee) await bindTaskThread(bindings, task, { targetProjectId: task.source.projectId, executionRoot: cwd });
}

export function assistantTaskOperations({ kernel, modelProviders, registry, projectRoot }) {
  return {
    async createAssistantTask({ source, agentId, requestId, parentTaskId, title, instructions, ...settings }) {
      const employee = agentId && registry.require(agentId);
      if (source.kind !== 'assistant' || !source.actor?.id.startsWith('external:') || !source.credentialId || !source.projectId)
        throw Error('外部委托缺少授权记录');
      if (!await checkAssistantGrant(projectRoot, source))
        throw Object.assign(denied(), { auditReason: 'task_enqueue_access_denied' });
      const selection = await routeForTask(modelProviders, employee, settings, kernel.summaries());
      const requestKey = assistantRequestId(source.projectId, source.credentialId, requestId);
      const task = await kernel.enqueue({
        kind: 'assistant', requestKey, title, instructions, agentId, agentName: employee?.name || selection.model, parentTaskId,
        conversationId: 'task-' + requestKey, lane: settings.followup ? kernel.get(parentTaskId)?.lane : requestKey,
        background: true, suppressContinuation: true, workProjectId: source.projectId, source,
        ...selection,
      });
      return taskStartupReceipt(kernel, task);
    },
    recordAssistantProgress: kernel.recordProgress,
    taskById: kernel.get,
  };
}

export async function deliverAssistantResult(events, task, attempts) {
  const { source } = task;
  const marker = { actor: actorId(source), callId: source.callId, tool: 'task_result', objectId: task.id, state: task.state };
  // Delivery can resume after the ledger was persisted but before its acknowledgement.
  const existing = attempts > 1 && (await events.history(source.projectId)).find(e => e.tool === marker.tool && e.objectId === task.id);
  const event = existing || await events.append(source.projectId, marker);
  return { eventId: event.id, projectId: source.projectId };
}
