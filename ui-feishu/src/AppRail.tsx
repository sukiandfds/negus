import { usePresence } from '../shared/shared/hooks/useMotion';
import { Bot, CalendarDays, CheckSquare, ChevronDown, ContactRound, FileText, Files, Grid2X2, Hash, MessageCircle, Puzzle, Settings, Star, Video, type LucideIcon } from 'lucide-react';
import { plugins } from './plugins';
import { Avatar } from '../shared/components/Avatar';
import { useRef } from 'react';
import { useDismissibleLayer } from '../shared/shared/hooks/useDismissibleLayer';
import type { Section } from '../shared/features/project-directory/model/workspaceTypes';

type Props = {
  section: Section;
  connected: boolean;
  open: boolean;
  onClose: () => void;
  onSearch: () => void;
  onSectionChange: (section: Section) => void;
  onSettings: () => void;
};

export function AppRail({ section, connected, open, onClose, onSectionChange, onSettings }: Props) {
  const drawer = usePresence(open);
  const rail = useRef<HTMLElement>(null);
  useDismissibleLayer({ active: open, onDismiss: onClose, isInside: target => target instanceof Node && Boolean(rail.current?.contains(target) || target instanceof Element && target.closest(".rail-backdrop, .mobile-navigation")) });
  const nav: { label: string; icon: LucideIcon; id?: Section }[] = [
    { label: '消息', icon: MessageCircle, id: 'messages' },
    { label: '工作伙伴', icon: Bot, id: 'employees' },
    { label: '任务', icon: CheckSquare, id: 'tasks' },
    { label: '云文档', icon: FileText }, { label: '视频会议', icon: Video },
    { label: '日历', icon: CalendarDays }, { label: '多维表格', icon: Grid2X2 },
    { label: '工作台', icon: Grid2X2 }, { label: '收藏', icon: Star },
    { label: '知识库', icon: Files }, { label: '通讯录', icon: ContactRound, id: 'employees' },
    { label: '应用中心', icon: Hash },
  ];
  const navigation = <>
      <div className="rail-profile"><Avatar name="N" /><span>Negus<small>我的工作空间</small></span><ChevronDown size={15} /></div>
      <nav>{nav.map(({ label, icon: Icon, id }) => <button key={label} className={`rail-item ${id === section ? 'selected' : ''} ${label === '通讯录' ? 'rail-secondary' : ''}`} title={id ? label : `${label} · 暂未接入`} disabled={!id}
        aria-current={id === section ? 'page' : undefined}
        onClick={() => { if (id) onSectionChange(id); }}><Icon size={18} /><span>{label}</span>
        </button>)}
        {plugins.length > 0 && <div className="rail-plugins" role="group" aria-label="自制插件">
          <div className="rail-item" title="自制插件"><Puzzle size={18} aria-hidden="true" /><span>自制插件</span></div>
          {plugins.map(({ id, name, Icon }) => (
            <button key={id} type="button" className={`rail-item ${section === id ? 'selected' : ''}`}
              title={name} aria-label={name} onClick={() => onSectionChange(id)}>
              <Icon size={18} /><span>{name}</span>
            </button>
          ))}
        </div>}
      </nav>
      <div className="rail-bottom"><button className="rail-item" onClick={onSettings}><Settings size={18} /><span>设置</span></button>
        <span className={`connection ${connected ? 'online' : ''}`}><i />{connected ? '已连接' : '正在连接'}</span></div>
  </>;
  return <>
    <aside className="app-rail" aria-label="功能导航" inert={!!drawer.shown}>{navigation}</aside>
    {drawer.shown && <>
      <div {...drawer.exitProps} className="rail-backdrop" aria-hidden="true" onClick={onClose} />
      <aside {...drawer.exitProps} ref={rail} className="app-rail expanded" aria-label="插件导航">
        {navigation}
      </aside>
    </>}
  </>;
}
