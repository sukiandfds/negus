import { motionDuration, reduced } from "../../../shared/hooks/useMotion";
import { useLayoutEffect, useRef, useState, type TouchEvent } from 'react';
import type { ConversationFilter } from '../model/workspaceTypes';

export const categories = [['all', '全部'], ['employees', '员工'], ['projects', '项目'], ['background', '后台']] as const;
const index = (id: ConversationFilter) => categories.findIndex(([key]) => key === id);

export function useFilterSwipe(filter: ConversationFilter, change: (filter: ConversationFilter) => void, enabled: boolean) {
  const root = useRef<HTMLElement>(null);
  const gesture = useRef<{x:number; y:number; dx:number; horizontal:boolean} | null>(null);
  const [neighbor, preview] = useState<ConversationFilter>();
  const [settling, settle] = useState(false);
  const active = index(filter);
  const direction = neighbor ? Math.sign(index(neighbor) - active) : 0;
  const pending = useRef<ConversationFilter | undefined>(undefined);
  const blockClick = useRef(0);
  const distance = useRef(0);

  function position(dx: number, target?: ConversationFilter) {
    const node = root.current;
    if (!node) return;
    distance.current = dx;
    node.style.setProperty('--offset', dx * 100 + '%');
    const ratio = target ? Math.abs(dx) * (index(target) - active) : 0;
    node.style.setProperty('--indicator', (active + ratio) * 100 + '%');
  }
  useLayoutEffect(() => {
    gesture.current = null;
    pending.current = undefined;
    preview(undefined);
    settle(false);
    position(0);
  }, [filter, enabled]);

  function finish(target?: ConversationFilter) {
    gesture.current = null;
    if (!target && !distance.current) { preview(undefined); return; }
    if (target) preview(target);
    settle(true);
    destination.current = target;
  }
  const destination = useRef<ConversationFilter | undefined>(undefined);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || !settling) return;
    const target = destination.current;
    function complete() {
      settle(false);
      preview(undefined);
      position(0);
      if (target) change(target);
      const next = pending.current;
      pending.current = undefined;
      if (next && next !== (target || filter)) requestAnimationFrame(() => finish(next));
    }
    if (reduced()) { complete(); return; }
    // Lay out the incoming rows at the drag position before transitioning both pages.
    node.getBoundingClientRect();
    position(target ? -Math.sign(index(target) - active) : 0, target);
    const duration = motionDuration(node, '--duration-overlay');
    const timer = window.setTimeout(complete, duration + 16);
    return () => window.clearTimeout(timer);
  }, [settling, filter, enabled]);

  return {
    root, neighbor, direction, settling,
    select(next: ConversationFilter) {
      if (settling) pending.current = next;
      else if (next !== filter) finish(next);
    },
    events: !enabled ? {} : {
      onTouchStartCapture(e: TouchEvent) {
        if (settling) return;
        if (e.touches.length !== 1) { finish(); return; }
        const {clientX:x, clientY:y} = e.touches[0];
        if (x < 22 || x > innerWidth - 22 || !(e.target instanceof Element) ||
          !e.target.closest('.contacts-scroll,.filter-track') || e.target.closest('.contact-more,[role=menu],input,select')) return;
        gesture.current = {x,y,dx:0,horizontal:false};
      },
      onTouchMoveCapture(e: TouchEvent) {
        const g = gesture.current;
        if (!g || settling) return;
        if (e.touches.length !== 1) { finish(); return; }
        const dx = e.touches[0].clientX - g.x;
        const dy = e.touches[0].clientY - g.y;
        if (!g.horizontal) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
          if (Math.abs(dx) < Math.abs(dy) * 1.25) { gesture.current = null; return; }
          g.horizontal = true;
        }
        const next = categories[active - Math.sign(dx)]?.[0];
        g.dx = Math.max(-1, Math.min(1, dx / (root.current?.clientWidth || innerWidth)));
        preview(next);
        position(next ? g.dx : g.dx * .12, next);
      },
      onTouchEndCapture() {
        const g = gesture.current;
        gesture.current = null;
        if (!g?.horizontal) return;
        blockClick.current = performance.now() + 350;
        finish(Math.abs(g.dx) >= .2 ? categories[active - Math.sign(g.dx)]?.[0] : undefined);
      },
      onTouchCancelCapture() { if (gesture.current) finish(); },
      onClickCapture(e: React.MouseEvent) {
        if (e.detail && performance.now() < blockClick.current) { e.preventDefault(); e.stopPropagation(); }
      },
    },
  };
}
