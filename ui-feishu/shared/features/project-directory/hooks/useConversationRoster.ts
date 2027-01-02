import { formatBodyPreview } from '../../conversations/model/taskNotice';
import { useMemo } from 'react';
import type { ChatRoom } from '../../group-chat/hooks/useGroupChats';
import { buildConversationDirectory, byLatest } from '../model/conversationDirectory';
import type { Conversation, ConversationFilter, ConversationState, DirectoryState } from '../model/workspaceTypes';
import { sortPinned } from './usePinnedConversations';

export function roomConversation(room: ChatRoom, projectName?: string): Conversation {
  return { id: 'group:' + room.id, kind: 'group', roomId: room.id, name: room.name, subtitle: projectName || '群聊' };
}

export function useConversationRoster(
  viewDirectory: DirectoryState,
  viewC: ConversationState,
  groupRooms: ChatRoom[],
  pinned: ReadonlyMap<string, number>,
  filter: ConversationFilter,
  origins: string[],
  showTasks: boolean
) {
  const roster = useMemo(() => {
    const buildDirectory = (sessions: typeof viewC.sessions, archived: boolean) =>
      buildConversationDirectory(viewDirectory, sessions, archived, viewC.cachedSessions, viewC.archivedByThread);
    const base = buildDirectory(viewC.sessions, viewC.archivedView);
    const labels = new Map(viewDirectory.projects.map(project => [project.projectId, project.name]));
    const rooms: Conversation[] = groupRooms
      .filter(room => Boolean(room.archived) === viewC.archivedView)
      .map(room => ({
        ...roomConversation(room, labels.get(room.projectId)),
        projectId: room.projectId,
        time: room.lastActivityAt,
        preview: formatBodyPreview(room.latestMessage?.role ? room.latestMessage : room.latestMessage?.text, base.employeesById),
        origin: room.createdBy,
        creatorName: room.creatorName,
      }));
    const byProject = new Map<string | undefined, Conversation[]>();
    for (const room of rooms) {
      if (!byProject.has(room.projectId)) byProject.set(room.projectId, []);
      byProject.get(room.projectId)!.push(room);
    }
    const forwardTargets =
      viewC.archivedView || viewC.sessions.some(session => session.archived)
        ? buildDirectory(
            viewC.sessions.filter(session => !session.archived),
            false
          ).all
        : base.all;
    return {
      ...base,
      forwardTargets,
      all: [...base.all, ...rooms],
      projects: base.projects
        .map(project => {
          const children = [...(project.children || []), ...(byProject.get(project.projectId) || [])].sort(byLatest);
          return { ...project, time: children[0]?.time || project.time, children };
        })
        .sort(byLatest),
    };
  }, [
    viewDirectory.projects,
    viewDirectory.statusByThread,
    viewDirectory.contextByThread,
    viewDirectory.contextTimeByThread,
    viewC.sessions,
    viewC.session,
    viewC.cachedSessions,
    viewC.archivedByThread,
    viewC.archivedView,
    groupRooms,
  ]);
  const filterOrigins = (items: Conversation[]): Conversation[] =>
    items.flatMap(item => {
      const children = item.children ? filterOrigins(item.children) : undefined;
      return origins.includes(item.origin === 'assistant' ? 'assistant' : item.main && item.agentId ? 'employee' : 'user') ||
        children?.length
        ? [{ ...item, children }]
        : [];
    });
  const rosterFor = (category: ConversationFilter) => category === 'background'
    ? sortPinned(
        roster.all.filter(item => item.kind !== 'group' && item.origin === 'assistant'),
        pinned
      )
    : category === 'employees'
      ? roster.employees
      : category === 'projects'
        ? roster.projects
        : filterOrigins(sortPinned(roster.all, pinned));
  const selected = roster.all.find(v => v.threadId === viewC.selectedId);
  const { forwardTargets } = roster;
  return { visibleRoster: rosterFor(showTasks ? 'background' : filter), rosterFor, selected, forwardTargets, hasRoster: roster.all.length > 0 };
}
