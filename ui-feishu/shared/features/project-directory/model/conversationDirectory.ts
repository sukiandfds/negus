import { byLatest, conversationKey, mainMessageTime } from '../../../../../windows/server/project-directory/conversation-order.mjs';
import { newerExecution, terminalExecution } from '../../conversations/state/conversationStore';
import { idleStatus } from '../../execution/hooks/useCodexExecution';
import { conversationStatus } from './presentation';
import { PREVIEW_SIZE } from '../../conversations/data/conversationSnapshot';
import { formatBodyPreview, latestMessagePreview, visibleTaskPreview } from '../../conversations/model/taskNotice';
import type { DirectoryConversation, DirectoryProject, ProjectRuntimeStatus } from './types';
import type { ConversationStore, ThreadSnapshot } from '../../conversations/state/conversationStore';
import type { Conversation, ConversationState, DirectoryState } from './workspaceTypes';

type Entry = DirectoryConversation & { role?: string; targetProjectId?: string | null };
declare module '../../../../../windows/server/project-directory/conversation-order.mjs' {
  export function mainMessageTime(entry: DirectoryConversation, session?: ConversationState['sessions'][number]): string | null;
}
export { byLatest, conversationKey };
export const uniqueConversations = (items: Conversation[]) => [...new Map(items.map(item => [conversationKey(item), item])).values()].sort(byLatest);
export const snapshotStatusByThread = (store: Pick<ConversationStore, 'committed' | 'live' | 'get'>,
  _selectedId: string, projects: DirectoryState['projects']) => {
  const statuses: Record<string, ThreadSnapshot['executionStatus']> = {};
  const directoryStatus = new Map<string, ProjectRuntimeStatus>();
  for (const project of projects) for (const item of project.conversations || []) {
    if (item.threadId && item.status) {
      directoryStatus.set(item.threadId, item.status);
      if (terminalExecution(item.status)) statuses[item.threadId] = { ...idleStatus(item.threadId), ...item.status,
        phase: item.status.phase as ThreadSnapshot['executionStatus']['phase'], turnId: item.status.turnId || '' };
    }
  }
  for (const [id, view] of store.committed) {
    const status = view.executionStatus, directory = directoryStatus.get(id);
    if (!directory || (status.active && directory.active && status.turnId && directory.turnId === status.turnId)
      || (terminalExecution(status) && (newerExecution(status, directory)
        || (status.turnId && status.turnId === directory.turnId && !newerExecution(directory, status))))) statuses[id] = status;
  }
  for (const [id, patch] of store.live) {
    const status = patch.executionStatus, directory = directoryStatus.get(id);
    if (status && (!terminalExecution(directory) || !status.active || newerExecution(status, directory!))) statuses[id] = status;
  }
  return statuses;
};

// Directory metadata is authoritative; body loading only supplements messages.
export const mergeDirectoryProjects = (previous: DirectoryState['projects'], next: DirectoryState['projects']) => {
  const byId = new Map(previous.map(project => [project.id, project]));
  return next.map(project => {
    const old = byId.get(project.id);
    const cached = new Map((old?.conversations || []).map(item => [item.threadId || item.id, item]));
    const children = new Map<string, DirectoryConversation>();
    for (const item of project.conversations || []) {
      const key = item.threadId || item.id;
      const previousItem = cached.get(key);
      children.set(key, previousItem ? { ...previousItem, ...item } : item);
    }
    return { ...old, ...project, conversations: [...children.values()] };
  });
};

// Every view points to the same conversation identity and existing navigation route.
export function buildConversationDirectory(directory: DirectoryState, sessions: ConversationState['sessions'], archived: boolean, cachedSessions?: ConversationState['cachedSessions'], archivedByThread: Record<string, boolean> = {}) {
  const employeesById = new Map(directory.projects.flatMap(project => project.employeeId ? [[project.employeeId, project.name] as const] : []));
  const withPreview = (summary: typeof sessions[number]) => {
    const cached = cachedSessions?.get(summary.threadId);
    if (!cached) return summary;
    const preview = latestMessagePreview(cached.messages.slice(-PREVIEW_SIZE));
    // Activity clocks can advance during recovery. Only compare message clocks for preview ownership.
    const version = summary.sourceRevision;
    const current = version && (cached.sourceRevision === version || cached.sourceRevision?.startsWith(version + '|'));
    const listedAt = summary.latestMessageAt || (summary.latestMessage ? summary.updatedAt : undefined);
    const listedTime = Date.parse(listedAt || '') || 0;
    const bodyTime = Date.parse(preview?.latestMessageAt || '') || 0;
    const pending = !current && summary !== cached && (version ? listedTime >= bodyTime
      : listedTime > bodyTime && (summary.latestMessage || summary.cachedPreview !== cached.cachedPreview));
    const text = pending && visibleTaskPreview(summary.latestMessage);
    const listed = text ? (text.startsWith('助手：') ? { role: 'assistant' as const, text: text.slice(3) } : text)
      : pending && summary.cachedPreview;
    return { ...summary, cwd: summary.cwd ?? cached.cwd, createdBy: summary.createdBy ?? cached.createdBy,
      creatorName: summary.creatorName ?? cached.creatorName,
      latestMessage: undefined, latestMessageAt: pending && listedAt ? listedAt : preview?.latestMessageAt,
      cachedPreview: listed || preview?.cachedPreview };
  };
  sessions = sessions.map(withPreview);
  const summaries = new Map(sessions.map(s => [s.threadId, s]));
  const activityTime = (id: string, time?: string | null) => {
    const compaction = directory.contextByThread[id] === 'compacting' ? directory.contextTimeByThread?.[id] : null;
    return compaction && Date.parse(compaction) > (Date.parse(time || '') || 0) ? compaction : time;
  };
  const toConversation = (project: DirectoryProject, entry: Entry): Conversation => {
    const listed = summaries.get(entry.threadId || '');
    const cached = cachedSessions?.get(entry.threadId || '');
    const session = listed || (cached && withPreview(cached));
    const isTask = /^(task|handoff)-/.test(entry.conversationId || '');
    const sessionTime = session?.latestMessageAt || session?.updatedAt;
    const directoryTime = entry.lastActivityAt;
    const directoryIsNewer = Boolean(directoryTime) && (!sessionTime || Date.parse(directoryTime!) > (Date.parse(sessionTime) || 0));
    const status = directory.statusByThread[entry.threadId || ''] || entry.status;
    return {
      id: entry.id, name: entry.main && project.employeeId ? project.name : entry.title || session?.title || entry.id,
      subtitle: project.name, agentId: entry.role === 'standard' && !entry.main ? undefined : project.employeeId, threadId: entry.threadId,
      conversationId: entry.conversationId, main: entry.main, pending: entry.pendingOpen,
      origin: isTask || entry.nativeSubagent ? 'assistant' : entry.createdBy || session?.createdBy || (session && !project.employeeId ? 'codex' : undefined),
      creatorName: entry.creatorName || session?.creatorName,
      nativeSubagent: entry.nativeSubagent || session?.nativeSubagent,
      projectId: entry.targetProjectId || project.projectId || project.id,
      time: entry.main && project.employeeId ? mainMessageTime(entry, session)
        : activityTime(entry.threadId || '', directoryIsNewer ? directoryTime : sessionTime || entry.lastActivityAt || entry.updatedAt),
      active: Boolean(status?.active), label: conversationStatus(status, directory.contextByThread[entry.threadId || '']),
      preview: formatBodyPreview(cached ? session?.cachedPreview : (directoryIsNewer && entry.cachedPreview || session?.cachedPreview || entry.cachedPreview), employeesById,
        entry.nativeSubagent || session?.nativeSubagent ? undefined : project.employeeId, entry.main), session,
    };
  };
  const all: Conversation[] = [];
  const employees: Conversation[] = [];
  const projects: Conversation[] = [];
  for (const project of directory.projects) {
    const entries = (project.conversations || []) as Entry[];
    const mainEntry = entries.find(entry => entry.main || entry.threadId === project.mainThreadId);
    const mainArchived = Boolean(mainEntry && (archivedByThread[mainEntry.threadId || ''] ?? mainEntry.archived));
    const available = entries.filter(entry => Boolean(archivedByThread[entry.threadId || ''] ?? entry.archived) === archived);
    const rows = available.filter(entry => entry.role !== 'project').map(entry => toConversation(project, entry));
    const groupRows = available.filter(entry => entry.role === 'project').map(entry => toConversation(project, entry));
    if (project.kind === 'employee') {
      if ((archived && !rows.length) || (!archived && mainArchived)) continue;
      const main = rows.find(row => row.main) || (!archived && !mainArchived ? toConversation(project, {
        id: `${project.id}:main`, title: project.name, main: true,
        threadId: project.mainThreadId, conversationId: project.mainConversationId,
        pendingOpen: !project.mainThreadId, status: project.status,
      }) : null);
      if (!main) continue;
      const mainActive = Boolean((directory.statusByThread[main.threadId || ''] || mainEntry?.status)?.active);
      const workRows = [...rows.filter(row => !row.main), ...groupRows];
      const activeWork = workRows.filter(row => row.active);
      const activeCount = Number(mainActive) + activeWork.length;
      const employee = {
        ...main,
        active: mainActive,
        label: activeCount > 1 ? `正在进行 ${activeCount} 项工作`
          : mainActive ? '正在主对话工作'
            : groupRows.some(row => row.active) ? '正在群聊工作'
              : activeWork.length ? '正在处理后台任务' : '',
        children: uniqueConversations(workRows),
      };
      employees.push(employee);
      const employeeRows = rows.map(row => row.main
        ? { ...row, label: employee.label }
        : row);
      all.push(...employeeRows);
      if (!employeeRows.some(row => conversationKey(row) === conversationKey(main)) && main.threadId) all.push(main);
    } else {
      all.push(...rows);
      const main = rows.find(row => row.main || row.threadId === project.mainThreadId);
      projects.push({ id: `project:${project.id}`, kind: 'project', name: project.name,
        subtitle: '项目', projectId: project.projectId || project.id, time: project.lastActivityAt,
        active: main?.active, threadId: main?.threadId, conversationId: main?.conversationId, children: rows.filter(row => row !== main),
      });
    }
  }
  const listedThreads = new Set(all.map(row => row.threadId));
  for (const session of sessions) {
    if (Boolean(archivedByThread[session.threadId] ?? session.archived) !== archived) continue;
    if (session.conversationKind === 'group' || listedThreads.has(session.threadId)) continue;
    listedThreads.add(session.threadId);
    all.push({ id: session.threadId, name: session.title || '未命名对话', subtitle: '项目对话', projectId: session.directoryProjectId,
      threadId: session.threadId, time: activityTime(session.threadId, session.latestMessageAt || session.updatedAt), session,
      creatorName: session.creatorName,
      origin: session.nativeSubagent ? 'assistant' : session.createdBy || 'codex', nativeSubagent: session.nativeSubagent,
      active: Boolean(directory.statusByThread[session.threadId]?.active),
      label: conversationStatus(directory.statusByThread[session.threadId], directory.contextByThread[session.threadId]),
      preview: formatBodyPreview(session.cachedPreview, employeesById) });
  }
  // Only explicit project bindings establish membership; employee membership alone is insufficient.
  const byProject = new Map<string, Conversation[]>();
  for (const row of all) {
    if (!row.projectId) continue;
    const children = byProject.get(row.projectId);
    if (children) children.push(row);
    else byProject.set(row.projectId, [row]);
  }
  for (const project of projects) {
    const rows = byProject.get(project.projectId || '') || [];
    project.children = uniqueConversations([...(project.children || []), ...rows.filter(row => row.threadId !== project.threadId)]);
    const latest = project.children.find(row => row.time);
    if (latest && (!project.time || byLatest(latest, project) < 0)) project.time = latest.time;
  }
  return { all: uniqueConversations(all), employees: employees.sort(byLatest), projects: projects.sort(byLatest) };
}
