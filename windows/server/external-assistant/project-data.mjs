import { actorName, denied } from './access.mjs';

export const projectThread = (p, id) => id && p.conversations?.find(row => row.threadId === id
  && (!row.targetProjectId || row.targetProjectId === p.projectId));
export const missingProjectThread = id => Object.assign(denied(), { missingProjectThread: id });
export const missingProjectEmployee = id => Object.assign(denied(), { missingProjectEmployee: id });
export function projectMismatchMessage(project, projects, error) {
  if (!project) return;
  const { missingProjectThread: id, missingProjectEmployee: employee } = error;
  if (id && projects.some(other => other.projectId !== project.projectId
    && other.conversations.some(row => row.threadId === id && (!row.targetProjectId || row.targetProjectId === other.projectId)))) {
    return '此对话属于另一已授权项目，请用 conversation_list 核对项目与对话编号。';
  }
  if (employee && projects.some(other => other.projectId !== project.projectId && other.employeeId === employee)) {
    return '此员工属于另一已授权项目，请用 employee_list 核对项目与员工编号。';
  }
}

// The UI lists a task under its employee and its work project using the same thread.
function projectConversations(projects) {
  const tasks = new Map();
  for (const project of projects) {
    for (const row of project.conversations || []) {
      if (row.role !== 'task' || !row.targetProjectId || row.targetProjectId === project.projectId) continue;
      if (!tasks.has(row.targetProjectId)) tasks.set(row.targetProjectId, []);
      tasks.get(row.targetProjectId).push(row);
    }
  }
  return project => [...(project.conversations || []), ...(tasks.get(project.projectId) || [])];
}

export async function projectsFor(directory, allowed) {
  const {projects} = await directory.list();
  const conversationsFor = projectConversations(projects);
  return projects.filter(p => allowed(p.projectId)).map(p => ({
    ...p, conversations:conversationsFor(p).filter(c=>!c.targetProjectId || allowed(c.targetProjectId)),
  }));
}

export const conversationBinding = (project, row) => ({
  threadId: row.threadId,
  conversationId: row.conversationId || (row.threadId === project.mainThreadId ? project.mainConversationId : undefined),
});

export const assistantSource = (project, ctx) => ({
  kind: 'assistant', projectId: project.projectId,
  actor: { id: 'external:' + ctx.actor, name: actorName(ctx.actor) },
  credentialId: ctx.credentialId, callId: ctx.callId,
});

// A task's work project takes precedence over its assignee's personal project.
// Only pre-project ledgers need the fallback to a bound source conversation.
export function projectData({ tasks, artifacts, roomDirectory, multiAgentDirectory }) {
  const rooms = p => (roomDirectory?.list() || []).filter(room => room.projectId === p.projectId);
  const belongs = (project, task, includeAssignee) => {
    const workProject = task.workProjectId || task.source?.projectId;
    if (workProject) {
      if (workProject === project.projectId) return true;
      // The project directory has already excluded rows outside the caller's grants.
      return includeAssignee && project.employeeId && project.employeeId === task.agentId
        && task.runtime?.threadId && project.conversations.some(row => row.role === 'task'
          && row.threadId === task.runtime.threadId && row.targetProjectId === workProject);
    }
    if (task.source?.threadId) return (includeAssignee || task.source.kind === 'conversation')
      && project.conversations.some(c => c.threadId === task.source.threadId && (!c.targetProjectId || c.targetProjectId === project.projectId));
    return Boolean(includeAssignee && project.employeeId && task.agentId === project.employeeId);
  };
  function* services(project, includeAssignee = false) {
    if (tasks) yield { service: tasks, allows: task => belongs(project, task, includeAssignee) };
    for (const room of rooms(project)) {
      const service = multiAgentDirectory?.get(room.id);
      if (service) yield { service, roomId: room.id, allows: task => !task.source?.projectId || task.source.projectId === project.projectId };
    }
  }
  function resolveTask(project, id, includeAssignee = false) {
    for (const { service, roomId, allows } of services(project, includeAssignee)) {
      const task = service.taskById ? service.taskById(id) : service.tasks().find(t => t.id === id);
      if (task && task.kind !== 'external' && allows(task)) return { service, roomId, task };
    }
    throw denied();
  }
  const ownedTasks = (project, includeAssignee = false) => [...services(project, includeAssignee)]
    .flatMap(({ service, allows }) => service.tasks().filter(allows));
  const records = project => {
    const ids = new Set(ownedTasks(project).map(t => t.id));
    const localRooms = rooms(project);
    return (artifacts?.list({}) || []).filter(a => a.taskId ? ids.has(a.taskId) :
      a.messageId && localRooms.some(r => roomDirectory.require(r.id).getMessage(a.messageId)?.artifactIds?.includes(a.id)))
      .map(a => ({ ...a, versions: a.versions.filter(v => v.version === a.currentVersion || v.workProjectId === project.projectId) }));
  };
  const reviews = project => records(project).flatMap(a => a.versions.filter(v => v.version === a.currentVersion).map(v => ({
    id: a.id, version: v.version, title: v.name, state: v.reviewDecision || 'pending', kind: 'artifact', task: a.taskId,
  })));
  return { rooms, services, ownedTasks, resolveTask, records, reviews };
}

export const startedBy = (task, ctx) => task.source?.kind === 'assistant'
  && task.source.actor?.id === 'external:' + ctx.actor && task.source.credentialId === ctx.credentialId;
