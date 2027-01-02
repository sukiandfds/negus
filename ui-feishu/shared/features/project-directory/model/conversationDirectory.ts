import { byLatest, conversationKey, mainMessageTime } from '../../../../../windows/server/project-directory/conversation-order.mjs';
import { newerExecution, terminalExecution } from '../../conversations/state/conversationStore';
import { idleStatus } from '../../execution/hooks/useCodexExecution';
import { conversationStatus } from './presentation';
import { mergeListRow } from '../../conversations/data/conversationSnapshot';
import { formatBodyPreview } from '../../conversations/model/taskNotice';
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
  selectedId: string, projects: DirectoryState['projects']) => {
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
  // A standalone compact/start can emit a native turn without a user request.
  // Keep its lifecycle in context status, including after reloading the page.
  for (const id of new Set([...Object.keys(statuses), selectedId])) {
    const context = store.live.get(id)?.contextStatus || store.committed.get(id)?.contextStatus;
    if (context?.phase === 'compacting' && !context.inTurn) statuses[id] = idleStatus(id);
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
export function buildConversationDirectory(directory: DirectoryState, sessions: ConversationState['sessions'], archived: boolean, cachedSessions?: ConversationState['cachedSessions'], archivedByThread: Record<string, boolean> = {}, previous?: ReadonlyMap<string, typeof sessions[number]>) {
  const employeesById = new Map(directory.projects.flatMap(project => project.employeeId ? [[project.employeeId, project.name] as const] : []));
  const withPreview = (summary: typeof sessions[number]) =>
    mergeListRow(summary, previous?.get(summary.threadId), cachedSessions?.get(summary.threadId));
  sessions = sessions.map(withPreview);
  const summaries = new Map(sessions.map(s => [s.threadId, s]));
  const activityTime = (id: string, time?: string | null) => {
    const compaction = directory.contextByThread[id] === 'compacting' ? directory.contextTimeByThread?.[id] : null;
    return compaction && Date.parse(compaction) > (Date.parse(time || '') || 0) ? compaction : time;
  };
  const toConversation = (project: DirectoryProject, entry: Entry): Conversation => {
    const listed = summaries.get(entry.threadId || '');
    const cached = cachedSessions?.get(entry.threadId || '');
    // A directory refresh can arrive before either the session index or the five-message page.
    const saved = entry.main && entry.threadId ? previous?.get(entry.threadId) : undefined;
    const cleared = entry.main && entry.messageCount === 0 && !entry.lastActivityAt && entry.cachedPreview === null;
    const body = listed || (cached && withPreview(cached)) || saved;
    const session = cleared && !cached ? undefined : body;
    const isTask = /^(task|handoff)-/.test(entry.conversationId || '');
    const sessionTime = session?.latestMessageAt || session?.updatedAt;
    const directoryTime = entry.lastActivityAt;
    const directoryIsNewer = Boolean(directoryTime) && (!sessionTime || Date.parse(directoryTime!) > (Date.parse(sessionTime) || 0));
    const sameBody = entry.sourceRevision && (cached?.sourceRevision === entry.sourceRevision
      || cached?.sourceRevision?.startsWith(entry.sourceRevision + '|'));
    const newerMain = entry.main && !sameBody && directoryIsNewer && entry.cachedPreview;
    const preview = newerMain || (cached ? session?.cachedPreview
      : cleared ? undefined : (directoryIsNewer && entry.cachedPreview || session?.cachedPreview || entry.cachedPreview || undefined));
    const status = directory.statusByThread[entry.threadId || ''] || entry.status;
    return {
      id: entry.id, name: entry.main && project.employeeId ? project.name : entry.title || session?.title || entry.id,
      subtitle: project.name, agentId: entry.role === 'standard' && !entry.main ? undefined : project.employeeId, threadId: entry.threadId,
      conversationId: entry.conversationId, sourceRevision: entry.sourceRevision, main: entry.main, pending: entry.pendingOpen,
      origin: isTask || entry.nativeSubagent ? 'assistant' : entry.createdBy || session?.createdBy || (session && !project.employeeId ? 'codex' : undefined),
      creatorName: entry.creatorName || session?.creatorName,
      nativeSubagent: entry.nativeSubagent || session?.nativeSubagent,
      projectId: entry.targetProjectId || project.projectId || project.id,
      time: entry.main && project.employeeId ? mainMessageTime(entry, session)
        : activityTime(entry.threadId || '', directoryIsNewer ? directoryTime : sessionTime || entry.lastActivityAt || entry.updatedAt),
      active: Boolean(status?.active), label: conversationStatus(status, directory.contextByThread[entry.threadId || '']),
      preview: formatBodyPreview(preview, employeesById,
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
      const workRows = [...rows.filter(row => !row.main), ...groupRows];
      const activeWork = workRows.filter(row => row.active);
      const activeCount = Number(main.active) + activeWork.length;
      const employee = {
        ...main,
        label: directory.contextByThread[main.threadId || ''] === 'compacting' ? main.label
          : activeCount > 1 ? `正在进行 ${activeCount} 项工作`
          : main.label || (groupRows.some(row => row.active) ? '正在群聊工作'
            : activeWork.length ? '正在处理后台任务' : ''),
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
  return { employeesById, all: uniqueConversations(all), employees: employees.sort(byLatest), projects: projects.sort(byLatest) };
}
