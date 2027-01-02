import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionDuration, reduced } from './useMotion';

type Row = { id: string; key: string; progress?: boolean; createdAt?: string | null };

// Use the same identity as React so pending rows and their receipts stay one message.
export function useMessageMotion(root: RefObject<HTMLElement | null>, scope: string, rows: Row[], follow?: RefObject<boolean>) {
  const outgoingTail = useRef<string | undefined>(undefined);
  const state = useRef({ scope: '', since: 0, seen: new Set<string>() });
  useLayoutEffect(() => {
    const node = root.current;
    const previous = outgoingTail.current;
    outgoingTail.current = undefined;
    const visible = scope && node && !document.hidden;
    if (!visible || scope !== state.current.scope) {
      state.current = { scope: visible ? scope : '', since: Date.now(), seen: new Set(rows.map(row => row.key)) };
      return;
    }
    const { since, seen } = state.current;
    const tail = rows.at(-1);
    // The progress row can arrive after the send. Compensate only its added
    // height while following the bottom, without writing any scroll position.
    if (previous && tail?.progress && rows.at(-2)?.key === previous && follow?.current && !reduced()) {
      const progress = node.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(tail.id)}"]`);
      const shift = Math.min(progress?.offsetHeight || 0, node.scrollHeight - node.clientHeight - node.scrollTop);
      if (progress && shift > 1) {
        const options = { duration: motionDuration(node, '--duration-medium'),
          easing: getComputedStyle(node).getPropertyValue('--ease-out').trim() };
        const top = node.getBoundingClientRect().top;
        for (let row = progress.previousElementSibling; row && row.getBoundingClientRect().bottom > top; row = row.previousElementSibling) {
          row.animate([{ translate: `0 ${shift}px` }, { translate: '0 0' }], options);
        }
        progress.animate([{ opacity: .35 }, { opacity: 1 }], options);
      }
    } else if (previous && tail?.key === previous) outgoingTail.current = previous;
    for (const row of rows) {
      if (seen.has(row.key)) continue;
      seen.add(row.key);
      // A late snapshot or a history page can add unseen IDs from before opening.
      if (!row.createdAt || !(Date.parse(row.createdAt) >= since) || reduced()) continue;
      const element = node.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(row.id)}"] [data-message-body]`);
      if (!element?.getClientRects().length) continue;
      // Keep the scroll anchor, avatar and actions in their final layout from frame one.
      const outgoing = element.dataset.messageBody === 'out';
      if (outgoing && row === tail) outgoingTail.current = row.key;
      const tall = element.offsetHeight > node.clientHeight / 2;
      const origin = outgoing ? 'right bottom' : 'left top';
      const start = outgoing ? '8px 40px' : '-4px 18px';
      const settle = outgoing ? '0 -1.5px' : '0 -0.75px';
      const style = getComputedStyle(element);
      element.animate([
        { translate: start, scale: tall ? '1' : outgoing ? '.92' : '.97',
          opacity: outgoing ? 1 : .72, transformOrigin: origin,
          easing: style.getPropertyValue('--ease-out').trim() },
        { translate: settle, scale: '1', opacity: 1, transformOrigin: origin, offset: .72,
          easing: 'ease-in-out' },
        { translate: '0 0', scale: '1', opacity: 1, transformOrigin: origin },
      ], { duration: motionDuration(element, outgoing ? '--duration-page' : '--duration-overlay') });
    }
  }, [scope, rows, root, follow]);
}
