import type { ComponentProps, ReactNode, Ref } from 'react';
import { JumpToLatest } from '../../../components/JumpToLatest/JumpToLatest';
import { useEdgeBounce } from '../../../shared/hooks/useEdgeBounce';
import styles from './ConversationView.module.css';

export function MessageViewport({ scrollRef, onScroll, edges, label, children, overlays, jump }: {
  scrollRef: Ref<HTMLDivElement>;
  onScroll: (root: HTMLDivElement) => void;
  edges: Parameters<typeof useEdgeBounce>[0];
  label: string;
  children: ReactNode;
  overlays?: ReactNode;
  jump: Omit<ComponentProps<typeof JumpToLatest>, 'className'>;
}) {
  const bounce = useEdgeBounce(edges);
  return <div className={styles.viewport}>
    <div className={styles.scrollArea} {...bounce} ref={scrollRef} onScroll={event => onScroll(event.currentTarget)}>
      <section className={styles.conversation} aria-label={label} aria-live="off">
        {children}
      </section>
    </div>
    {overlays}
    <JumpToLatest {...jump} className={styles.jumpToLatest} />
  </div>;
}

export function MessageRow({ id, selectionId = id, focused, selected, onSelect, children }: {
  id: string;
  selectionId?: string;
  focused?: boolean;
  selected?: ReadonlySet<string> | null;
  onSelect?: (id: string) => void;
  children: ReactNode;
}) {
  return <div data-message-id={id} data-focused={focused ? '' : undefined}>
    {selected && <label className={styles.selectMessage}>
      <input type="checkbox" aria-label={`选择消息 ${id}`} checked={selected.has(selectionId)}
        onChange={() => onSelect?.(selectionId)} />选择
    </label>}
    {children}
  </div>;
}
