import { startupConfirmed, tracksStartup } from './task-startup.mjs';
import { taskSourceActor } from './employee-task-access.mjs';
import { groupUrl, taskChatUrl } from '../conversations/links.mjs';
import { readJson, sendJson } from '../http/request-utils.mjs';

export function tasksWithDelivery(service, room) {
  if (!service) return [];
  return withTaskDetails(service.tasks(), service.deliveries(), room);
}

// Only the default list is scoped to the current conversation.
function relatedTo(source, task) {
  if (source.id && task.parentTaskId === source.id) return true;
  const sameThread = source.runtime.threadId && task.source?.threadId === source.runtime.threadId;
  if (source.source?.kind === 'conversation') return sameThread;
  if (source.agentId && task.agentId === source.agentId) return true;
  return sameThread && !task.workProjectId && !task.source.projectId && !task.source.roomId
    && source.agentId && task.source.agentId === source.agentId
    && source.conversationId && task.source.conversationId === source.conversationId;
}

export function sourceTaskRows(kernel, input, source, room, taskTarget) {
  if (!input.taskIds) {
    const rows = kernel.list().filter(task => room || relatedTo(source, task));
    return withTaskDetails(rows, kernel.deliveries(), room);
  }
  const targets = [...new Set(input.taskIds)].map(id => {
    const task = kernel.get(id);
    return task ? { task, ledger: kernel } : taskTarget?.(id);
  }).filter(target => target?.task && target.task.kind !== 'external');
  const rows = new Map();
  for (const [ledger, group] of Map.groupBy(targets, target => target.ledger)) {
    const tasks = group.map(target => target.task);
    const taskRoom = ledger === kernel ? room : ledger.taskRoom;
    for (const row of withTaskDetails(tasks, ledger.deliveries(), taskRoom)) rows.set(row.id, row);
  }
  return targets.map(({ task }) => rows.get(task.id));
}

export function listSourceTasks(kernel, input, source, profiles, taskTarget, room) {
  const result = {};
  if (input.delegatesOnly || (!room && !input.taskIds)) {
    result.delegates = profiles().filter(employee => employee.id !== source.agentId)
      .map(({ id, name, responsibility }) => ({ id, name, responsibility }));
  }
  if (!input.delegatesOnly) result.tasks = sourceTaskRows(kernel, input, source, room, taskTarget);
  return result;
}

export function deliveryDetails(delivery) {
  const receipt = delivery?.receipt;
  if (receipt?.threadId) return { ...delivery, target: "conversation", threadId: receipt.threadId };
  if (receipt?.eventId && receipt.projectId)
    return { ...delivery, target: "project", projectId: receipt.projectId, eventId: receipt.eventId };
  return delivery;
}

function withTaskDetails(tasks, receipts, room) {
  const deliveries = new Map();
  for (const delivery of receipts) {
    if (!deliveries.has(delivery.taskId)) deliveries.set(delivery.taskId, deliveryDetails(delivery));
  }
  const info = room?.info();
  return tasks.map(task => ({
    ...task,
    ...(!room && tracksStartup(task) && { startup: { confirmed: startupConfirmed(task) } }),
    ...(task.source?.kind === 'conversation' && { source: { ...task.source, actor: taskSourceActor(task.source) } }),
    url: room ? groupUrl(info.id) : taskChatUrl(task), delivery: deliveries.get(task.id),
    ...(room && { roomId: info.id, roomName: info.name, agentName: room.getAgent(task.agentId)?.name || task.agentId }),
  }));
}

export async function runTaskAction(agentTasks, { service, roomId }, taskId, action, actor) {
  if (agentTasks?.releaseHold?.() && (action !== 'stop' || roomId))
    throw Object.assign(Error('发布期间只接受后台任务停止请求'), { statusCode: 503 });
  if (!service?.tasks?.().some(task => task.id === taskId)) throw Object.assign(Error('任务不存在'), { statusCode: 404 });
  if (action === 'stop') return service.cancelTask(taskId, { actor });
  if (action === 'reconcile') await service.reconcileTask(taskId);
  else if (action === 'retry-delivery') await service.retryDelivery(`result:${taskId}`);
  else throw Object.assign(Error('不支持的任务操作'), { statusCode: 400 });
  return { accepted: true };
}

export function createTaskRoutes({ roomDirectory, multiAgentDirectory, agentTasks, employeeProjectDirectory }) {
  return async (request, response, url) => {
    if (url.pathname === '/api/tasks/register-existing' && request.method === 'POST') {
      const { threadId, providerId, expectedProviderId } = await readJson(request);
      sendJson(response, await agentTasks.registerExistingBackground({ threadId, providerId, expectedProviderId }));
      return true;
    }
    if (url.pathname === '/api/tasks' && request.method === 'GET') {
      const selected = url.searchParams.get('roomId');
      if (!selected && url.searchParams.get('source') === 'assistant') {
        const tasks = tasksWithDelivery(agentTasks).filter(task => task.kind === 'assistant');
        sendJson(response, { tasks });
        return true;
      }
      const tasks = [];
      for (const room of roomDirectory.list()) {
        if (selected && room.id !== selected) continue;
        const store = roomDirectory.require(room.id);
        tasks.push(...tasksWithDelivery(multiAgentDirectory.get(room.id), store));
      }
      if (!selected) for (const task of tasksWithDelivery(agentTasks)) tasks.push(task);
      const directory = selected ? null : await employeeProjectDirectory?.list?.();
      const nativeSubagents = (directory?.projects || []).flatMap(project => (project.conversations || [])
        .filter(conversation => conversation.nativeSubagent)
        .map(conversation => ({ ...conversation, projectId: project.id, label: 'Codex 子代理' })));
      sendJson(response, { tasks, nativeSubagents }); return true;
    }
    if (url.pathname === '/api/tasks/action' && request.method === 'POST') {
      const body = await readJson(request);
      const roomId = body.roomId;
      const service = roomId ? multiAgentDirectory.get(roomDirectory.require(roomId).info().id) : agentTasks;
      sendJson(response, await runTaskAction(agentTasks, { service, roomId }, body.taskId, body.action, { id: 'user', name: '我' }), 202);
      return true;
    }
    return false;
  };
}
