import { readJson, sendJson } from '../http/request-utils.mjs';

export function tasksWithDelivery(service, room) {
  if (!service) return [];
  const deliveries = new Map();
  for (const delivery of service.deliveries()) {
    if (!deliveries.has(delivery.taskId)) deliveries.set(delivery.taskId, delivery);
  }
  const info = room?.info();
  return service.tasks().map(task => ({
    ...task, delivery: deliveries.get(task.id),
    ...(room && { roomId: info.id, roomName: info.name, agentName: room.getAgent(task.agentId)?.name || task.agentId }),
  }));
}

export async function runTaskAction(agentTasks, { service, roomId }, taskId, action) {
  if (agentTasks?.releaseHold?.() && (action !== 'stop' || roomId))
    throw Object.assign(Error('发布期间只接受后台任务停止请求'), { statusCode: 503 });
  if (!service?.tasks?.().some(task => task.id === taskId)) throw Object.assign(Error('任务不存在'), { statusCode: 404 });
  if (action === 'stop') return service.cancelTask(taskId);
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
      sendJson(response, await runTaskAction(agentTasks, { service, roomId }, body.taskId, body.action), 202);
      return true;
    }
    return false;
  };
}
