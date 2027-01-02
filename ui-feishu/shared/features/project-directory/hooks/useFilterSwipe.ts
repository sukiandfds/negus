import { useLayoutEffect, useRef, useState, type TouchEvent } from 'react';
import type { ConversationFilter } from '../model/workspaceTypes';

export const categories = [['all', '全部'], ['employees', '员工'], ['projects', '项目'], ['background', '后台']] as const;
const index = (id: ConversationFilter) => categories.findIndex(([key]) => key === id);

export function useFilterSwipe(filter: ConversationFilter, change: (filter: ConversationFilter) => void, enabled: boolean) {
  const root = useRef<HTMLElement>(null);
  const gesture = useRef<{x:number; y:number; dx:number; horizontal:boolean} | null>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const active = index(filter);
  const [neighbor, preview] = useState<ConversationFilter>();
  const [motion, setMotion] = useState<{ target: ConversationFilter; low: number; high: number }>();
  const settling = !!motion;
  const blockClick = useRef(0);

  function position(page: number) {
    // Keep position changes local to the two moving layers, outside the list cascade.
    if (indicator.current) indicator.current.style.transform = 'translateX(' + page * 100 + '%)';
    if (track.current) track.current.style.transform = 'translateX(' + page * -100 + '%)';
  }
  useLayoutEffect(() => {
    gesture.current = null;
    preview(undefined);
    setMotion(undefined);
    position(active);
  }, [filter, enabled]);

  function finish(target = filter) {
    gesture.current = null;
    const page = index(target);
    const start = neighbor ? index(neighbor) : active;
    // Keep every page still in flight mounted when the transition reverses.
    setMotion(previous => ({
      target,
      low: Math.min(previous?.low ?? active, start, page),
      high: Math.max(previous?.high ?? active, start, page),
    }));
    preview(undefined);
  }

  useLayoutEffect(() => {
    if (!motion || !track.current) return;
    const { target } = motion;
    position(index(target));
    const [transition] = track.current.getAnimations();
    let current = true;
    function complete() {
      if (!current) return;
      setMotion(undefined);
      if (target !== filter) change(target);
    }
    if (transition) transition.finished.then(complete, complete);
    else complete();
    return () => { current = false; };
  }, [motion, filter, enabled]);

  const selected = motion?.target ?? filter;
  return {
    root, track, indicator, settling, selected,
    showPage(id: ConversationFilter) {
      if (!motion) return id === filter || id === neighbor;
      const page = index(id);
      return page >= motion.low && page <= motion.high;
    },
    select(next: ConversationFilter) {
      if (next !== selected) finish(next);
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
        position(active - (next ? g.dx : g.dx * .12));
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
        if (e.detail && performance.now() < blockClick.current && e.target instanceof Element && !e.target.closest('.filter-track')) { e.preventDefault(); e.stopPropagation(); }
      },
    },
  };
}
