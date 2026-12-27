import { useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDismissibleLayer } from '../../shared/hooks/useDismissibleLayer';
import './panel.css';

export function ProfileCard({ avatar, name, children }: { avatar: ReactNode; name: string; children: ReactNode }) {
  return <div className="profile-card">{avatar}<h3>{name}</h3><span>{children}</span></div>;
}

export function DetailStats({ rows }: {
  rows: { label: string; value: ReactNode; icon?: ReactNode }[];
}) {
  return <div className="detail-stats">
    {rows.map(({ label, value, icon }) => <span key={label}>{icon}{label}<strong>{value}</strong></span>)}
  </div>;
}

export function DetailsDrawer({ label, navigation, actions, tab, exitProps, onClose, children }: {
  label: string;
  navigation: ReactNode;
  actions: ReactNode;
  tab?: string;
  exitProps?: React.HTMLAttributes<HTMLElement>;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useDismissibleLayer({
    active: !exitProps?.inert, onDismiss: onClose,
    allowEscape: () => !document.querySelector('dialog[open],[role=menu]'),
    isInside: target => !(target instanceof Element) || Boolean(panel.current?.contains(target)
      || target.closest('.chat-activity,.sp-avatar-button,.list-filters,dialog,[role=menu]')),
  });
  return <aside {...exitProps} ref={panel} className="detail-panel status-panel" data-tab={tab ?? "info"} aria-label={label}>
    <nav aria-label={tab ? '助手状态' : label}>
      {navigation}
      <div className="sp-actions">{actions}</div>
      <button className="icon-button" aria-label={'关闭' + label} onClick={onClose}><X size={18}/></button>
    </nav>
    <div className="sp-body" key={tab}>{children}</div>
  </aside>;
}
