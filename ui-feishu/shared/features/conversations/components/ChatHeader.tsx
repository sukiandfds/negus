import { useId, type ReactNode } from 'react';
import { ChevronLeft, Files, MessageCircle, PanelRight } from 'lucide-react';
import type { ChatTab } from '../../project-directory/model/workspaceTypes';

type Controls = {
  name: string;
  origin?: ReactNode;
  status?: string;
  disabled?: boolean;
  details: boolean;
  toggleDetails: () => void;
  running: boolean;
};

export function ChatHeader({ avatar, label, subtitle, onBack, tab = 'messages', onTabChange, fileCount = 0, controls }: {
  avatar: ReactNode; label: '对话' | '群聊'; subtitle: string; controls: Controls;
  onBack: () => void; tab?: ChatTab; onTabChange?: (tab: ChatTab) => void; fileCount?: number;
}) {
  const id = useId();
  return <header className="chat-header direct-header">
    <div className="direct-title-row">
      <button className="icon-button mobile-back" aria-label="返回消息列表" onClick={onBack}><ChevronLeft size={23}/></button>
      <button type="button" className="sp-avatar-button" aria-label={label === '群聊' ? '查看群聊详情' : '查看助手状态'}
        disabled={controls.disabled} aria-expanded={controls.details} onClick={controls.toggleDetails}>{avatar}</button>
      <div className="chat-title">
        <h1 aria-busy={!controls.name}>{controls.name
          ? <button className="chat-name" popoverTarget={id}>{controls.name}</button>
          : <span aria-hidden="true">&nbsp;</span>}</h1>
        <div popover="auto" id={id} className="chat-full-name">{controls.name}</div>
        <div className="chat-status">
          {controls.origin}
          <span>{subtitle}</span>
          {controls.status && <span>{controls.status}</span>}
        </div>
      </div>
      <button className="icon-button chat-activity" aria-label={label + '详情'} disabled={controls.disabled} aria-expanded={controls.details}
        title={label + '详情' + (controls.running ? ' · 正在运行' : '')} onClick={controls.toggleDetails}>
        <i className={controls.running ? 'chat-running' : undefined}><PanelRight size={17}/></i>
      </button>
    </div>
    <nav className="conversation-tabs" aria-label="对话内容">
      <button aria-pressed={tab === 'messages'} onClick={() => onTabChange?.('messages')}>
        <MessageCircle size={14} aria-hidden="true" />消息
      </button>
      <button disabled={!onTabChange} title={onTabChange ? undefined : '群聊文件页签暂未接入，附件可在消息中查看'}
        aria-pressed={tab === 'files'} onClick={() => onTabChange?.('files')}>
        <Files size={14} aria-hidden="true" />文件{fileCount ? <span>{fileCount}</span> : null}
      </button>
    </nav>
  </header>;
}
