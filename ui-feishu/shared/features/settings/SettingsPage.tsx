import { ThemeChoices, type Appearance } from './ThemeChoices';
import { usePageMotion } from '../../shared/hooks/useMotion';
import { useEffect, useRef, useState } from 'react';
import { Palette, ArrowLeft, Link, BarChart3, ClipboardList, Image, LayoutDashboard, RefreshCw, Search, Settings2 } from 'lucide-react';
import { NativeCodexSettings } from '../native-codex/NativeCodexSettings';
import { ExternalAssistant } from '../external-assistant/ExternalAssistant';
import { ConnectionsSettings } from '../connections/ConnectionsSettings';
import { ImageSettings } from '../image-generation/ImageSettings';
import { ChannelManager } from '../models/components/ChannelManager';
import { WorkspacePanel } from '../desktop/WorkspacePanel';
import { ProjectProgressApp } from '../project-progress/ProjectProgressApp';
import { ProjectManagementApp } from '../project-management/ProjectManagementApp';
import { SystemPanel } from '../device/SystemPanel';
import type { CodexModel } from '../models/model/types';
import type { DeviceInfo } from '../device/model/types';
import type { DirectoryProject } from '../project-directory/model/types';
import type { ComponentProps } from "react";
import type { GroupRoom } from '../group-chat/model/types';
import { recordUse } from '../../shared/api/recordUse';
import styles from './SettingsPage.module.css';

interface SettingsProps {
  appearance: Appearance;
  onClose: () => void;
  connected: boolean;
  device: DeviceInfo | null;
  projectId: string;
  projectRoot: string;
  projects: DirectoryProject[];
  rooms: GroupRoom[];
  destination: {page?: string; project?: string};
  onTasks: () => void;
  workspace: Omit<ComponentProps<typeof WorkspacePanel>, "onClose" | "onTasks">;
  models: CodexModel[];
  currentModel: string;
}

export function SettingsPage({ destination, onTasks, appearance, models, currentModel, projects, rooms, workspace, ...system }: SettingsProps) {
  const { onClose } = system;
  const [category, setCategory] = useState(() => destination.page || new URLSearchParams(location.search).get('settings'));
  const [selection, setSelection] = useState(() => destination.project || new URLSearchParams(location.search).get('settingsProject'));
  const projectId = selection || system.projectId;
  const [search, setSearch] = useState('');
  const modelOrigin = useRef('');
  const [dirty, setDirty] = useState(false);
  const groups = [
    {name:'工作与项目', ids:['workspace','progress','management']},
    {name:'账号与模型', ids:['connections','model','image']},
    {name:'外观', ids:['appearance']},
    {name:'系统与维护', ids:['codex','external','system']},
  ];
  const categories = [
    { id: 'codex', label: 'Codex 原生功能', icon: Settings2, panel: <NativeCodexSettings /> },
    { id: 'external', label: '外部助手活动', icon: ClipboardList, panel: <ExternalAssistant /> },
    { id: 'connections', label: '账号连接', icon: Link, panel: <ConnectionsSettings /> },
    { id: 'image', label: '图片生成', icon: Image, panel: <ImageSettings onDirty={setDirty} /> },
    { id: 'model', label: '模型设置', icon: Settings2, panel: <ChannelManager models={models} currentModel={currentModel} onClose={() => modelOrigin.current ? setCategory(modelOrigin.current) : onClose()} /> },
    { id: 'appearance', label: '外观', icon: Palette, panel: <section>
      <h2>主题</h2>
      <ThemeChoices icons appearance={appearance} className={styles.themes} />
    </section> },
    { id: 'workspace', label: '工作台', icon: LayoutDashboard, panel: <WorkspacePanel onTasks={onTasks} onClose={onClose} {...workspace} /> },
    { id: 'progress', label: '项目进度', feature: 'project_progress', icon: BarChart3, panel: <div className={styles.featurePanel}><ProjectProgressApp key={projectId} projectId={projectId} /></div> },
    { id: 'management', label: '项目管理', feature: 'project_entries', icon: ClipboardList, panel: <div className={styles.featurePanel}>
      <ProjectManagementApp key={projectId} projectId={projectId} room={rooms.find(room => room.projectId === projectId && !room.archived)} />
    </div> },
    { id: 'system', label: '设备与更新', icon: RefreshCw, panel: <SystemPanel {...system} /> },
  ];
  const selected = categories.find(entry => entry.id === category) ?? categories.find(entry => entry.id === 'appearance') ?? categories[0];
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty]);
  const leave = (next: () => void) => { if (!dirty || window.confirm('放弃未保存的修改？')) next(); };
  const choose = (entry: typeof categories[number]) => {
    if (selected.id === entry.id) return;
    leave(() => {
      if (entry.feature) recordUse(entry.feature);
      if (entry.id === 'model') modelOrigin.current = selected.id;
      setDirty(false);
      setCategory(entry.id);
    });
  };
  const content = useRef<HTMLElement>(null);
  useEffect(() => { content.current?.scrollTo(0, 0); }, [selected.id, projectId]);
  const motion = usePageMotion<HTMLDivElement>(selected.id + ":" + projectId);
  return <div className={styles.page}>
    <aside className={styles.navigation} aria-label="设置导航">
      <div className={styles.navHeading}><button type="button" title="返回" aria-label="返回原页面" onClick={() => leave(onClose)}><ArrowLeft size={20} /></button><h2 ref={title} tabIndex={-1}>设置</h2></div>
      <div className={styles.search}><Search size={16} /><input aria-label="搜索设置" placeholder="搜索设置" value={search} onChange={e => setSearch(e.target.value)} /></div>
      <nav>{groups.map(group => {
        const entries = group.ids.map(id => categories.find(entry => entry.id === id)!)
          .filter(entry => (group.name + entry.label).includes(search.trim()));
        if (!entries.length) return null;
        const active = group.ids.includes(selected.id);
        return <div key={group.name} className={styles.group} data-active={active}>
          <button type="button" className={styles.groupName} aria-pressed={active}
            onClick={() => { if (!active) choose(entries[0]); }}>{group.name}</button>
          <div className={styles.groupItems} data-single={group.ids.length === 1}>{entries.map(entry =>
            <button key={entry.id} type="button" aria-current={selected.id === entry.id ? 'page' : undefined}
              className={selected.id === entry.id ? styles.selected : ''} onClick={() => choose(entry)}>
              <entry.icon size={18} />{entry.label}
            </button>)}</div>
        </div>;
      })}</nav>
      <span className={styles.brand}>NEGUS</span>
    </aside>
    <main ref={content} className={styles.content}><div ref={motion} className={styles.contentInner}>
      {selected.feature && projects.length > 1 && <select aria-label="选择项目" className={styles.control} value={projectId}
        onChange={event => {
          const nextProject = event.target.value;
          const url = new URL(window.location.href);
          url.searchParams.set('settingsProject', nextProject);
          url.searchParams.delete('item');
          url.hash = '';
          window.history.replaceState(window.history.state, '', url);
          setSelection(nextProject);
          recordUse(selected.feature);
        }}>
        {projects.map(project => <option key={project.id} value={project.projectId || project.id}>{project.name}</option>)}
      </select>}
      {selected.panel}
    </div></main>
  </div>;
}
