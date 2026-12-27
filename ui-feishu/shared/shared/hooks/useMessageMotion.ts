import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionDuration, reduced } from './useMotion';

type Row = { id: string; key: string; createdAt?: string | null };

// Use the same identity as React so pending rows and their receipts stay one message.
export function useMessageMotion(root: RefObject<HTMLElement | null>, scope: string, rows: Row[]) {
  const state = useRef({ scope: '', since: 0, seen: new Set<string>() });
  useLayoutEffect(() => {
    const node = root.current;
    const visible = scope && node && !document.hidden;
    if (!visible || scope !== state.current.scope) {
      state.current = { scope: visible ? scope : '', since: Date.now(), seen: new Set(rows.map(row => row.key)) };
      return;
    }
    const { since, seen } = state.current;
    for (const row of rows) {
      if (seen.has(row.key)) continue;
      seen.add(row.key);
      // A late snapshot or a history page can add unseen IDs from before opening.
      if (!row.createdAt || !(Date.parse(row.createdAt) >= since) || reduced()) continue;
      const element = node.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(row.id)}"]`);
      if (!element?.getClientRects().length) continue;
      element.animate([{ translate: '0 5px' }, { translate: '0 0' }], {
        duration: motionDuration(element, '--duration-medium'),
        easing: getComputedStyle(element).getPropertyValue('--ease-out').trim(),
      });
    }
  }, [scope, rows, root]);
}
