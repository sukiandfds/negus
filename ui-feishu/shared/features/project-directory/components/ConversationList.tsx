import { useEdgeBounce } from '../../../shared/hooks/useEdgeBounce';
import { useState } from 'react';
import { ArchiveRangeDialog } from './ArchiveRangeDialog';
import { Archive, CheckSquare, Square, ListFilter, Menu, Plus, RefreshCw, Search, MessageCircle, Users } from 'lucide-react';
import syncStyles from '../../conversations/components/MessageActions.module.css';
import { ConversationRows } from './ConversationRows';
import { DropdownMenu } from '../../../components/DropdownMenu';
import type { useThreadResidency } from '../../conversations/hooks/useThreadResidency';
import type { Conversation, ConversationFilter, ConversationState, Section } from '../model/workspaceTypes';

type Props = {
  c: ConversationState;
  residency: ReturnType<typeof useThreadResidency>;
  section: Section;
  query: string;
  filter: ConversationFilter;
  origins: string[];
  onOriginsChange: (origins: string[]) => void;
  opening: string;
  openError: string;
  hasRoster: boolean;
  initialReady: boolean;
  visibleRoster: Conversation[];
  onQueryChange: (query: string) => void;
  onFilterChange: (filter: ConversationFilter) => void;
  onRefresh: () => Promise<unknown>;
  onCreate: () => void;
  onCreateGroup: () => void;
  pinned: Pick<ReadonlySet<string>, 'has'>;
  onTogglePin: (item: Conversation) => void;
  onRenameRoom: (roomId: string, name: string) => Promise<void>;
  onArchiveRoom: (roomId: string, archived: boolean) => Promise<void>;
  selectedRoomId: string;
  onOpen: (item: Conversation) => void;
  onOpenNavigation: () => void;
};

export function ConversationList({ c, residency, section, query, filter, origins, onOriginsChange, opening, openError, hasRoster, initialReady, visibleRoster, onQueryChange, onFilterChange, onRefresh, onCreate, onCreateGroup, pinned, onTogglePin, onRenameRoom, onArchiveRoom, selectedRoomId, onOpen, onOpenNavigation }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [archiveRange, setArchiveRange] = useState(false);
  const edgeBounce = useEdgeBounce();
  return <aside className="message-list" aria-label="员工、项目和任务对话列表">
      <header className="list-heading"><button className="icon-button mobile-navigation" aria-label="打开功能菜单" onClick={onOpenNavigation}><Menu size={21} /></button><h2>{section === 'employees' ? '工作伙伴' : section === 'tasks' ? '任务' : '消息'}</h2><div>
        <button className="icon-button" title="刷新会话" aria-label="刷新会话" aria-busy={refreshing} disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            try { await Promise.allSettled([residency.refresh(), onRefresh()]); }
            finally { setRefreshing(false); }
          }}><RefreshCw size={16} className={refreshing ? syncStyles.spinning : undefined} /></button>
        <DropdownMenu label="添加" icon={<Plus size={19} />} items={[{ label: '新建对话', icon: <MessageCircle />, onClick: onCreate, disabled: c.creating }, { label: '创建群聊', icon: <Users />, onClick: onCreateGroup }]} /></div></header>
      <label className="list-search"><Search size={15} /><input id="conversation-search" placeholder="搜索联系人、对话" value={query} onChange={e => onQueryChange(e.target.value)} /></label>
      {section !== 'tasks' && <div className="list-filters"><DropdownMenu label="筛选会话" title="展示会话" align="start" icon={<ListFilter size={15} />} items={[
        { label: '全部会话', icon: origins.length === 3 ? <CheckSquare size={15} /> : <Square size={15} />, checked: origins.length === 3, onClick: () => onOriginsChange(origins.length === 3 ? [] : ['user', 'assistant', 'employee']) },
        ...([['user', '来自用户'], ['assistant', '来自助手'], ['employee', '员工会话']] as const).map(([id, label]) => ({ label, icon: origins.includes(id) ? <CheckSquare size={15} /> : <Square size={15} />, checked: origins.includes(id), onClick: () => onOriginsChange(origins.includes(id) ? origins.filter(value => value !== id) : [...origins, id]) })),
        { label: '按时间归档', icon: <Archive size={15} />, disabled: c.archivedView, onClick: () => setArchiveRange(true) },
      ]} />{([['all', '全部'], ['employees', '员工'], ['projects', '项目'], ['background', '后台']] as const).map(([id, label]) => <button key={id} className={filter === id ? 'active' : ''} aria-pressed={filter === id} onClick={() => onFilterChange(id)}>{label}</button>)}
        <button className={`archive-filter ${c.archivedView ? 'active' : ''}`} title={c.archivedView ? '返回活动对话' : '查看已归档对话'} aria-label={c.archivedView ? '返回活动对话' : '查看已归档对话'} onClick={() => void c.setArchiveViewMode(!c.archivedView)}><Archive size={15} /></button></div>}
      {(c.archiveError || openError) && <p role="alert">{c.archiveError || openError}</p>}
      <div className="contacts-scroll" {...edgeBounce}>
        {(initialReady || hasRoster) ? <ConversationRows items={visibleRoster} loadedThreads={residency.loaded} c={c} opening={opening} query={query} onOpen={onOpen} pinned={filter === 'all' || filter === 'background' ? pinned : undefined} onTogglePin={filter === 'all' || filter === 'background' ? onTogglePin : undefined} onRenameRoom={onRenameRoom} onArchiveRoom={onArchiveRoom} selectedRoomId={selectedRoomId} /> : null}

      </div>
      <footer className="list-footer"><ListFilter size={14} />{section === 'tasks' || filter === 'background' ? '任务数' : filter === 'employees' ? '员工人数' : filter === 'projects' ? '项目数' : c.archivedView ? '已归档对话' : '对话数'}<span>{initialReady ? visibleRoster.length : '同步中…'}</span></footer>
      {archiveRange && <ArchiveRangeDialog items={visibleRoster} archive={c.archiveSession} onClose={() => setArchiveRange(false)} />}
    </aside>;
}
