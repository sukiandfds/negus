import { useRef, type TouchEvent, type WheelEvent } from 'react';

export function useEdgeBounce({ hasOlder = false, hasNewer = false } = {}) {
  const touch = useRef<React.Touch | null>(null);
  const lastEdge = useRef(0);

  function bounce(root: HTMLElement, target: EventTarget, delta: number) {
    const bottom = root.scrollHeight - root.clientHeight;
    if (bottom <= 1 || !delta) return;
    const atEdge = delta < 0 ? !hasOlder && root.scrollTop <= 0 : !hasNewer && root.scrollTop >= bottom - 1;
    if (!atEdge || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // A trackpad can keep sending momentum events long after hitting the edge.
    const now = performance.now();
    const previous = lastEdge.current;
    lastEdge.current = now;
    if (previous && now - previous < 240) return;
    for (let node = target instanceof Element ? target : null; node && node !== root; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
    }
    root.animate([
      { translate: '0 0', easing: 'ease-out' },
      { translate: delta < 0 ? '0 4px' : '0 -4px', offset: .32, easing: 'ease-in-out' },
      { translate: '0 0' },
    ], 220);
  }

  return {
    onWheel(event: WheelEvent<HTMLElement>) {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      bounce(event.currentTarget, event.target, event.deltaY);
    },
    onTouchStart(event: TouchEvent<HTMLElement>) {
      touch.current = event.touches.length === 1 ? event.touches[0] : null;
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      const start = touch.current;
      if (event.touches.length !== 1) {
        touch.current = null;
        return;
      }
      if (!start) return;
      const finger = event.touches[0];
      const delta = start.clientY - finger.clientY;
      if (Math.abs(delta) < 6) return;
      touch.current = finger;
      if (Math.abs(delta) > Math.abs(start.clientX - finger.clientX)) bounce(event.currentTarget, event.target, delta);
    },
  };
}
