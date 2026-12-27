import { usePresence } from '../shared/hooks/useMotion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDismissibleLayer } from '../shared/hooks/useDismissibleLayer';
import styles from '../features/conversations/components/ConversationActions.module.css';

type MenuItem = { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; checked?: boolean };

type Props = { title?: string; label: string; icon: ReactNode; align?: 'start' | 'end'; items: MenuItem[] };

export function DropdownMenu({ label, icon, items, title, align = 'end' }: Props) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const { shown, exitProps } = usePresence(position);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (position) menu.current?.querySelector('button')?.focus();
  }, [position]);
  useDismissibleLayer({
    active: Boolean(position),
    onDismiss: () => setPosition(null),
    isInside: target => target instanceof Node && Boolean(menu.current?.contains(target) || trigger.current?.contains(target)),
    restoreFocus: () => trigger.current?.focus(),
  });
  const choose = (item: MenuItem) => {
    if (item.checked === undefined) {
      setPosition(null);
      trigger.current?.focus();
    }
    item.onClick();
  };
  return (
    <>
      <button
        ref={trigger}
        className="icon-button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(position)}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect();
          setPosition(
            position
              ? null
              : {
                  top: Math.max(8, Math.min(rect.bottom + 4, innerHeight - items.length * 40 - 15)),
                  left: Math.max(8, Math.min(align === 'start' ? rect.left : rect.right - 150, innerWidth - 158)),
                }
          );
        }}
      >
        {icon}
      </button>
      {shown &&
        createPortal(
          <div ref={menu} className={styles.menu} role="menu" style={shown} {...exitProps}>
            {title && <div style={{ padding: '6px 10px', color: 'var(--color-text-muted)', fontSize: 'var(--text-label)' }}>{title}</div>}
            {items.map(item => (
              <button
                key={item.label}
                role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={item.checked}
                disabled={item.disabled}
                onClick={() => choose(item)}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
