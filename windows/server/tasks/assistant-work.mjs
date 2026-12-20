import { createHash } from 'node:crypto';
import { actorName } from '../external-assistant/access.mjs';
import { withProjectAccess } from '../execution/execution-policy.mjs';
import { bindTaskThread } from './task-thread.mjs';
import { routeForTask } from './model-policy.mjs';
import { taskStartupReceipt } from './task-startup.mjs';

export const assistantRequestId = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const actorId = source => source.actor.id.slice('external:'.length);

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
  }));
  task.runtime.threadId = session.threadId;
  if (employee) await bindTaskThread(bindings, task, { targetProjectId: task.source.projectId, executionRoot: cwd });
}

export function assistantTaskOperations({ kernel, modelProviders, registry }) {
  return {
    async createAssistantTask({ source, agentId, requestId, parentTaskId, title, instructions, ...settings }) {
      const employee = agentId && registry.require(agentId);
      if (!settings.followup) {
        const seen = new Set();
        const ancestors = [source.sourceTaskId, parentTaskId];
        while (ancestors.length) {
          const id = ancestors.pop();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const ancestor = kernel.get(id);
          if (!ancestor) continue;
          if (ancestor.kind === 'assistant' && ancestor.agentId === agentId && ancestor.instructions === instructions)
            throw Object.assign(Error('这项工作已在当前交接链中派发'), { statusCode: 409, publicWorkError: true });
          ancestors.push(ancestor.source?.sourceTaskId, ancestor.parentTaskId, ancestor.resultOf);
        }
        if (seen.size >= 24) throw Object.assign(Error('交接链已达到轮次上限'), { statusCode: 409, publicWorkError: true });
      }
      if (source.kind !== 'assistant' || !source.actor?.id.startsWith('external:') || !source.credentialId || !source.projectId)
        throw Error('外部委托缺少来源记录');
      const selection = await routeForTask(modelProviders, employee, settings, kernel.summaries());
      const requestKey = assistantRequestId(source.projectId, source.credentialId, requestId);
      const task = await kernel.enqueue({
        kind: 'assistant', requestKey, title, instructions, agentId, agentName: employee?.name || selection.model, parentTaskId,
        conversationId: 'task-' + requestKey, lane: settings.followup ? kernel.get(parentTaskId)?.lane : requestKey,
        background: true, suppressContinuation: true, workProjectId: source.projectId, source,
        ...(settings.waitForResult && { waitForResult: true }),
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
