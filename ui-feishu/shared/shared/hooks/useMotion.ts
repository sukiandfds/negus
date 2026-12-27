import { useLayoutEffect, useRef, useState } from 'react';

// Production CSS may shorten 200ms to .2s. Web Animations and timers use ms.
export function motionDuration(node: Element, token: string) {
  const value = getComputedStyle(node).getPropertyValue(token).trim();
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
}

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const mobileLayout = matchMedia('(max-width:760px), (max-width:1100px) and (orientation:portrait)');

// Trigger only for navigation identity changes. Live data and scroll never restart the effect.
export function usePageMotion<T extends HTMLElement>(identity: string, desktopOnly = false) {
  const ref = useRef<T>(null);
  const previous = useRef(identity);
  useLayoutEffect(() => {
    const changed = previous.current !== identity;
    previous.current = identity;
    const node = ref.current;
    if (!changed || !node || reduced() || (desktopOnly && mobileLayout.matches)) return;
    const motion = node.animate([{ opacity: .62 }, { opacity: 1 }], {
      duration: motionDuration(node, '--duration-medium'),
      easing: getComputedStyle(node).getPropertyValue('--ease-out').trim(),
    });
    return () => motion.cancel();
  }, [identity, desktopOnly]);
  return ref;
}

// Keep the same DOM node for a reversal. An exit can finish without a
// transitionend event (hidden surface, same-frame toggle or motion disabled).
export function usePresence<T>(value: T) {
  const [last, retain] = useState(value);
  const exiting = !value && !!last;
  useLayoutEffect(() => {
    if (value || reduced()) { retain(value); return; }
    if (!exiting) return;
    const timeout = window.setTimeout(() => retain(value),
      motionDuration(document.documentElement, '--duration-overlay') + 32);
    return () => window.clearTimeout(timeout);
  }, [value, exiting]);
  return {
    shown: value || last,
    exitProps: {
      'data-presence': '',
      inert: exiting || undefined,
      'data-exiting': exiting ? '' : undefined,
      onTransitionEnd: exiting ? (event: React.TransitionEvent) => {
        if (event.currentTarget === event.target && event.propertyName === 'opacity'
          && getComputedStyle(event.currentTarget).opacity === '0') retain(value);
      } : undefined,
    },
  };
}
