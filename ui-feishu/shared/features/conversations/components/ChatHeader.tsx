import { useId, type ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, FileText, Files, MessageCircle, PanelRight, Plus } from 'lucide-react';
import type { ChatTab } from '../../project-directory/model/workspaceTypes';

type Controls = {
  name: string;
  origin: ReactNode;
  status?: string;
  details: boolean;
  toggleDetails: () => void;
  running: boolean;
};

export function ChatHeader({ avatar, title, subtitle, actions, onBack, tab = 'messages', onTabChange, fileCount = 0, controls }: {
  avatar: ReactNode; title?: ReactNode; subtitle: string; actions?: ReactNode; controls?: Controls;
  onBack: () => void; tab?: ChatTab; onTabChange?: (tab: ChatTab) => void; fileCount?: number;
}) {
  const id = useId();
  if (controls) return <header className="chat-header direct-header">
    <div className="direct-title-row">
      <button className="icon-button mobile-back" aria-label="返回消息列表" onClick={onBack}><ChevronLeft size={23}/></button>
      {avatar}
      <div className="chat-title">
        <h1><button className="chat-name" popoverTarget={id}>{controls.name}</button></h1>
        <div popover="auto" id={id} className="chat-full-name">{controls.name}</div>
        <div className="chat-status">
          {controls.origin}
          <span>{subtitle}</span>
          {controls.status && <span>{controls.status}</span>}
        </div>
      </div>
      <button className="icon-button chat-activity" aria-label="对话详情" aria-expanded={controls.details}
        title={controls.running ? '对话详情 · 正在运行' : '对话详情'} onClick={controls.toggleDetails}>
        <i className={controls.running ? 'chat-running' : undefined}><PanelRight size={17}/></i>
      </button>
    </div>
    <nav className="conversation-tabs" aria-label="对话内容">
      <button aria-pressed={tab === 'messages'} onClick={() => onTabChange?.('messages')}>消息</button>
      <button aria-pressed={tab === 'files'} onClick={() => onTabChange?.('files')}>文件{fileCount ? ' ' + fileCount : ''}</button>
    </nav>
  </header>;
  return <header className="chat-header">
    <div className="chat-title-row">
      <button className="icon-button mobile-back" aria-label="返回消息列表" onClick={onBack}><ArrowLeft size={20} /></button>
      {avatar}
      <div className="chat-title"><h1>{title}</h1><span>{subtitle}</span></div>
      {actions && <div className="header-tools">{actions}</div>}
    </div>
    <nav className="chat-tabs" aria-label="对话内容">
      <button className={tab === 'messages' ? 'active' : ''} onClick={() => onTabChange?.('messages')}><MessageCircle size={14} />消息</button>
      <button disabled title="云文档暂未接入"><FileText size={14} />云文档</button>
      <button className={tab === 'files' ? 'active' : ''} disabled={!onTabChange} title={onTabChange ? undefined : '群聊文件页签暂未接入，附件可在消息中查看'} onClick={() => onTabChange?.('files')}><Files size={14} />文件{fileCount ? <span>{fileCount}</span> : null}</button>
      <button disabled title="扩展页签暂未接入" aria-label="添加页签"><Plus size={15} /></button>
    </nav>
  </header>;
}
