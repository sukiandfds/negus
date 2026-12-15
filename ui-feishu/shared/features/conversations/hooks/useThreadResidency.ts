import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchJson } from '../../../shared/api/http';

const empty: ReadonlySet<string> = new Set();

// This is live process state. Keep it out of the persisted conversation cache.
export function useThreadResidency() {
  const [loaded, setLoaded] = useState(empty);
  const inFlight = useRef<{ controller: AbortController; done: Promise<void> } | null>(null);
  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current.done;
    const controller = new AbortController();
    const done = fetchJson<{ threadIds: string[] }>('/api/thread-residency', AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]))
      .then(({ threadIds }) => new Set(threadIds))
      .catch(() => empty)
      .then(next => {
        if (!controller.signal.aborted) {
          setLoaded(previous => previous.size === next.size && [...next].every(id => previous.has(id)) ? previous : next);
        }
      })
      .finally(() => { if (inFlight.current?.controller === controller) inFlight.current = null; });
    inFlight.current = { controller, done };
    return done;
  }, []);

  useEffect(() => {
    const refreshVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    refreshVisible();
    const timer = window.setInterval(refreshVisible, 5000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('negus:realtime-recovered', refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
      window.removeEventListener('negus:realtime-recovered', refreshVisible);
      inFlight.current?.controller.abort();
      inFlight.current = null;
    };
  }, [refresh]);

  return { loaded, refresh };
}
