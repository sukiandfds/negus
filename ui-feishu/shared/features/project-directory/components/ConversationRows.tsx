import { usePresence } from '../../../shared/hooks/useMotion';
import { fetchJson } from '../../../shared/api/http';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Clock3, Pin, Users } from 'lucide-react';
import { ConversationActions } from '../../conversations/components/ConversationActions';
import { ConversationOrigin } from './ConversationOrigin';
import { SmallTag } from '../../../components/SmallTag';
import { Avatar, AvatarDot } from '../../../components/Avatar';
import { compactTime } from '../model/presentation';
import { conversationKey } from '../model/conversationDirectory';
import { pinKey } from '../hooks/usePinnedConversations';
import { visibleTaskPreview } from '../../conversations/model/taskNotice';
import type { Conversation, ConversationState } from '../model/workspaceTypes';

function Children({ open, label, children }: { open: boolean; label: string; children: () => React.ReactNode }) {
  const { shown, exitProps } = usePresence(open);
  return shown ? <div {...exitProps} className="conversation-children" aria-label={label}>{children()}</div> : null;
}

import { canDelete } from './DeleteSessions';
type Props = {
  onDelete?: (row:Conversation)=>void;
  onProject?: (page:string, project:string) => void;
  items: Conversation[];
  c: Pick<ConversationState, 'project' | 'selectedId' | 'archivedView' | 'archiveBusyIds' | 'archiveSession' | 'unarchiveSession'>;
  opening: string;
  query: string;
  onOpen: (item: Conversation) => void;
  pinned?: Pick<ReadonlySet<string>, 'has'>;
  onTogglePin?: (item: Conversation) => void;
  onRenameRoom?: (roomId: string, name: string) => Promise<void>;
  onArchiveRoom?: (roomId: string, archived: boolean) => Promise<void>;
  selectedRoomId?: string;
  loadedThreads?: ReadonlySet<string>;
};

const kindAppearance = {
  project: { icon: Folder, color: 'blue' },
  group: { icon: Users, color: 'sage' },
  automation: { icon: Clock3, color: 'rose' },
};

function rowColor(item: Conversation) {
  if (item.kind) return kindAppearance[item.kind].color;
  if (item.agentId) return undefined;
  if (item.main) return 'violet';
  return item.origin === 'assistant' || item.nativeSubagent ? 'ochre' : 'blue';
}

// Shared flat/tree rows for recent chats, employees, projects and task conversations.
export function ConversationRows({
  onDelete, onProject,
  items,
  c,
  opening,
  query,
  onOpen,
  pinned,
  onTogglePin,
  onRenameRoom,
  onArchiveRoom,
  selectedRoomId,
  loadedThreads,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const term = query.trim();
  const [result, setResult] = useState<{ term: string; archived: boolean; ids: Set<string>; error: string }>();
  useEffect(() => {
    if (!term) {
      setResult(undefined);
      return;
    }
    const abort = new AbortController();
    const archived = c.archivedView;
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ search: term, archived: archived ? '1' : '0' });
      try {
        const data = await fetchJson<{ ids: string[]; failed: number }>('/api/sessions?' + params, abort.signal);
        if (!abort.signal.aborted)
          setResult({ term, archived, ids: new Set(data.ids), error: data.failed ? data.failed + ' 个 Codex 目录搜索失败' : '' });
      } catch (e) {
        if (!abort.signal.aborted) setResult({ term, archived, ids: new Set(), error: e instanceof Error ? e.message : '搜索失败' });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [term, c.archivedView]);
  const hits = result?.term === term && result.archived === c.archivedView ? result : undefined;
  const searchTerm = term.toLowerCase();
  const matches = (item: Conversation): boolean =>
    !term ||
    Boolean(item.threadId && hits?.ids.has(item.threadId)) ||
    [item.name, item.subtitle, item.label].some(label => label?.toLowerCase().includes(searchTerm)) ||
    Boolean((item.roomId || item.agentId) && visibleTaskPreview(item.preview).toLowerCase().includes(searchTerm)) ||
    Boolean(item.children?.some(matches));
  const render = (item: Conversation) => {
    if (!matches(item)) return null;
    const key = item.kind ? item.id : conversationKey(item);
    const isExpanded = expanded.has(key) || Boolean(query && item.children?.some(matches));
    const expandable = item.children !== undefined;
    const group = item.kind === 'group' && Boolean(item.roomId);
    const employeeMain = Boolean(item.main && item.agentId);
    const resident = Boolean(item.threadId && !item.roomId && loadedThreads?.has(item.threadId));
    const isPinned = pinned?.has(pinKey(item));
    const inThread = item.threadId && item.threadId === c.selectedId;
    const current = item.roomId ? item.roomId === selectedRoomId : !selectedRoomId && inThread;
    const Icon = item.kind && kindAppearance[item.kind].icon;
    const toggleChildren = () => setExpanded(previous => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
    const archive = () => {
      if (group && item.roomId && onArchiveRoom) void onArchiveRoom(item.roomId, !c.archivedView);
      else if (c.archivedView) void c.unarchiveSession(item.threadId!);
      else void c.archiveSession(item.threadId!);
    };
    return (
      <div className="conversation-branch" key={key}>
        <div className={`contact-row ${expandable ? 'expandable' : ''} ${current ? 'current' : ''}`}>
          <button
            className="contact-main"
            data-morandi={rowColor(item)}
            disabled={Boolean(opening)}
            onClick={() => onOpen(item)}
            aria-label={`打开${item.name}${item.main ? '单聊' : ''}`}
            aria-current={inThread ? 'true' : undefined}
          >
            {Icon ? (
              <span className="avatar" aria-hidden="true">
                <Icon size={21} />
                {resident && <AvatarDot pulsing={item.active} />}
              </span>
            ) : (
              <Avatar
                name={item.name}
                projectRoot={item.session?.cwd}
                agentId={item.agentId}
                active={resident}
                pulsing={Boolean(item.active)}
              />
            )}
            <span className="contact-text">
              <span className="contact-top">
                <strong>{item.name}</strong>
                <ConversationOrigin origin={item.origin} creatorName={item.creatorName} nativeSubagent={item.nativeSubagent} />
                {item.main && (
                  <SmallTag className="agent-tag" tone="violet">
                    Agent
                  </SmallTag>
                )}
                {isPinned && <Pin size={12} aria-label="已置顶" />}
                <time>{compactTime(item.time)}</time>
              </span>
              <span className="contact-preview">
                {opening === item.id
                  ? '正在进入…'
                  : item.label || visibleTaskPreview(item.preview) || (item.main ? (item.time ? '查看消息记录' : '点击开始交流') : item.subtitle)}
              </span>
            </span>
          </button>
          {expandable && (
            <button
              className="icon-button contact-expand"
              aria-label={`${isExpanded ? '折叠' : '展开'}${item.name}`}
              aria-expanded={isExpanded}
              onClick={toggleChildren}
            >
              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          )}
          {!expandable && (item.session || group || onTogglePin) && (
            <ConversationActions
              conversationId={item.conversationId || undefined}
              copyId={item.roomId}
              onRename={group && item.roomId && onRenameRoom ? name => onRenameRoom(item.roomId!, name) : undefined}
              unavailableForward={group}
              showArchive={!employeeMain || c.archivedView}
              session={
                item.session
                  ? { ...item.session, title: item.name }
                  : {
                      threadId: item.threadId || '',
                      title: item.name,
                      source: 'codex',
                      updatedAt: item.time || '',
                      messageCount: null,
                      latestUser: '',
                      latestAssistant: '',
                    }
              }
              pinOnly={!item.threadId && !group}
              pinned={isPinned}
              onTogglePin={onTogglePin ? () => onTogglePin(item) : undefined}
              archived={c.archivedView}
              disabled={!group && c.archiveBusyIds.has(item.threadId || '')}
              className="contact-more"
              onDelete={onDelete && canDelete(item) ? ()=>onDelete(item) : undefined}
              onArchive={archive}
            />
          )}
        </div>
        {item.kind === 'project' && item.projectId && onProject && (
          <div className="project-links" role="group" aria-label={item.name + '项目导航'}>
            <button aria-expanded={item.threadId ? undefined : isExpanded} onClick={item.threadId ? () => onOpen(item) : toggleChildren}>讨论</button>
            <button onClick={() => onProject('progress', item.projectId!)}>进度</button>
            <button onClick={() => onProject('management', item.projectId!)}>管理</button>
          </div>
        )}
        {expandable && (
          <Children open={isExpanded} label={`${item.name}的关联对话`}>
            {() => item.children!.length ? (
              item.children!.map(render)
            ) : (
              <p className="branch-empty">{item.main ? '暂无外派对话' : '暂无关联对话'}</p>
            )}
          </Children>
        )}
      </div>
    );
  };
  return (
    <>
      {hits?.error && <p role="alert">{hits.error}</p>}
      {term && !hits && <p className="ui-state" role="status" aria-busy="true">正在搜索对话…</p>}
      {items.some(matches)
        ? items.map(render)
        : (!term || hits) && !hits?.error && <div className="list-empty ui-state">{term ? '没有匹配的对话' : '暂无对话'}</div>}
    </>
  );
}
