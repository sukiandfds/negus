import { deviceBase } from '../shared/shared/device';
import { ThemeChoices, type Appearance } from '../shared/features/settings/ThemeChoices';
import { usePresence } from '../shared/shared/hooks/useMotion';
import { Bot, CalendarDays, CheckSquare, ChevronDown, LayoutDashboard, FileText, Files, Grid2X2, Hash, MessageCircle, MoreHorizontal, Settings, Star, Video, type LucideIcon } from 'lucide-react';
import { plugins } from './plugins';
import { Avatar } from '../shared/components/Avatar';
import { useLayoutEffect, useRef } from 'react';
import { useDismissibleLayer } from '../shared/shared/hooks/useDismissibleLayer';
import type { Section } from '../shared/features/project-directory/model/workspaceTypes';

const nav: { label: string; icon: LucideIcon; id: Section }[] = [
  { label: '消息', icon: MessageCircle, id: 'messages' },
  { label: '工作伙伴', icon: Bot, id: 'employees' },
  { label: '任务', icon: CheckSquare, id: 'tasks' },
];

const pending = [
  { label: '云文档', icon: FileText }, { label: '视频会议', icon: Video },
  { label: '日历', icon: CalendarDays }, { label: '多维表格', icon: Grid2X2 },
  { label: '收藏', icon: Star },
  { label: '知识库', icon: Files }, { label: '应用中心', icon: Hash },
];

type Props = {
  section: Section;
  connected: boolean;
  open: boolean;
  onClose: () => void;
  appearance: Appearance;
  onSectionChange: (section: Section) => void;
  onSettings: (page?: string) => void;
};

export function AppRail({ section, connected, open, appearance, onClose, onSectionChange, onSettings }: Props) {
  const drawer = usePresence(open);
  const rail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const toggle = rail.current?.parentElement?.querySelector<HTMLButtonElement>('.mobile-navigation');
    rail.current?.querySelector<HTMLElement>('[aria-current="page"], nav button.selected')?.focus({ preventScroll: true });
    return () => toggle?.focus({ preventScroll: true });
  }, [open]);
  useDismissibleLayer({ active: open, onDismiss: onClose, isInside: target => target instanceof Node && Boolean(rail.current?.contains(target) || target instanceof Element && target.closest(".rail-backdrop, .mobile-navigation")) });
  const status = connected ? '已连接' : '正在连接';
  const navigate = (id: Section) => {
    onSectionChange(id);
    onClose();
  };
  const navigation = <>
    <a className="rail-profile" href={deviceBase ? "/" : undefined} title={deviceBase ? "返回设备列表" : undefined}>
      <div className="rail-avatar">
        <Avatar name="N" size="small" />
        <span className={connected ? 'online' : ''} role="status" title={status} aria-label={status} />
      </div>
      <strong>Negus<small>{deviceBase.slice(1) || "我的工作空间"}</small></strong>
    </a>
    <nav>
      {nav.map(({ label, icon: Icon, id }) => {
        const current = id === section;
        return <button key={label} className={`rail-item ${current ? 'selected' : ''}`}
          title={label} aria-label={label} aria-description={id === 'employees' ? '通讯录' : undefined} aria-current={current ? 'page' : undefined} onClick={() => navigate(id)}>
          <Icon size={19} /><span>{label}{id === "employees" && <small className="rail-alias">通讯录</small>}</span>
        </button>;
      })}
      <button type="button" className="rail-item" title="工作台" onClick={() => { onSettings('workspace'); onClose(); }}>
        <LayoutDashboard size={19}/><span>工作台</span>
      </button>
      {plugins.length > 0 && <div className="rail-plugins" role="group" aria-label="自制插件">
        <h3>工具 · 自制插件</h3>
        {plugins.map(({ id, name, Icon }) => (
          <button key={id} type="button" className={`rail-item ${section === id ? 'selected' : ''}`}
            aria-current={section === id ? 'page' : undefined} title={name} aria-label={name} onClick={() => navigate(id)}>
            <Icon size={19} /><span>{id === "plugin:dsdivex" ? "后台浏览器" : name}<small>{id === 'plugin:dsdivex' ? 'DSDiveX · 指令准备' : id === 'plugin:image-border' ? '图片处理' : ''}</small></span>
          </button>
        ))}
      </div>}
      <details className="rail-more">
        <summary className="rail-item" aria-label="更多功能" title="更多功能">
          <MoreHorizontal size={19} /><span>更多功能</span><ChevronDown size={15} />
        </summary>
        <p>待接入 · 暂不可用</p>
        {pending.map(({ label, icon: Icon }) =>
          <button key={label} className="rail-item" disabled title={`${label} · 暂未接入`} aria-label={`${label} · 暂未接入`}>
            <Icon size={19} /><span>{label}</span>
          </button>)}
      </details>
    </nav>
    <div className="rail-bottom">
      <div className="rail-appearance"><ThemeChoices appearance={appearance} icons className="rail-themes" /></div>
      <button className="rail-item" title="设置" aria-label="设置" onClick={() => { onSettings(); onClose(); }}>
        <Settings size={19} /><span>设置</span>
      </button>
    </div>
  </>;
  return <>
    <aside className="app-rail" aria-label="功能导航" inert={!!drawer.shown}>{navigation}</aside>
    {drawer.shown && <>
      <div {...drawer.exitProps} className="rail-backdrop" aria-hidden="true" onClick={onClose} />
      <aside {...drawer.exitProps} ref={rail} id="mobile-rail" className="app-rail expanded" aria-label="插件导航">
        {navigation}
      </aside>
    </>}
  </>;
}
