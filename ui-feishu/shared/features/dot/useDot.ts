import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchJson, postJson } from '../../shared/api/http';
import { observeProjectStream, onFeatureChange } from '../../shared/api/projectEvents';

type Update = { id: string; revision: string; label: string };
export type DotItem = {
  id: string; revision?: string; title: string; projectName: string; owner: string;
  state: string; label: string; updatedAt?: string; nextAt?: string; summary?: string;
  href?: string; destination?: string; taskHref?: string; resultSummary?: string; deliveryError?: string; followed: boolean; unread: boolean;
};
export type DotBriefing = {
  unreadCount: number; updates: Update[]; checkedAt: string; scheduleIssue?: string; focusId?: string;
  assistant: { agentId: string; threadId?: string; conversationId?: string } | null;
  sections: { id: string; label: string; items: DotItem[] }[];
};
type Updates = Pick<DotBriefing, 'unreadCount' | 'updates'>;
export type DotAction = 'follow' | 'unfollow' | 'read';

export function useDot(visible: boolean) {
  const [briefing, setBriefing] = useState<DotBriefing>();
  const [updates, setUpdates] = useState<Updates>({ unreadCount: 0, updates: [] });
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pending, setPending] = useState('');
  const [loading, setLoading] = useState(visible);
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0, inFlight = false, again = false;
    async function load() {
      if (controller.signal.aborted) return;
      if (inFlight) { again = true; return; }
      inFlight = true;
      try {
        const result = await fetchJson<DotBriefing>('/api/dot/briefing' + (visible ? '' : '?updates=1'), controller.signal);
        if (controller.signal.aborted) return;
        setUpdates({ unreadCount: result.unreadCount, updates: result.updates });
        if (visible) { setBriefing(result); setError(''); }
      } catch (reason) {
        if (visible && !controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : '简报读取失败');
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          if (again) { again = false; schedule(); }
        }
      }
    }
    const schedule = () => {
      if (!timer) timer = window.setTimeout(() => { timer = 0; void load(); }, 450);
    };
    refreshRef.current = () => { if (visible) setLoading(true); void load(); };
    if (visible) setLoading(true);
    void load();
    const stream = observeProjectStream();
    stream.onopen = schedule;
    stream.onmessage = event => {
      try {
        const { type, phase } = JSON.parse(event.data);
        if (type === 'tasks_changed' || type === 'connected' || type === 'user_input_requested' || type === 'user_input_resolved'
          || (type === 'execution_status' && ['waitingOnUserInput', 'waitingOnApproval'].includes(phase)))
          schedule();
      } catch { /* Ignore malformed stream events. */ }
    };
    const unsubscribe = onFeatureChange(feature => { if (feature === 'dot_follow') schedule(); });
    const onVisibility = () => { if (document.visibilityState === 'visible') schedule(); };
    document.addEventListener('visibilitychange', onVisibility);
    // The scheduler has no change event. Refresh its read model while Dot is open.
    const poll = visible ? window.setInterval(onVisibility, 30_000) : 0;
    return () => {
      controller.abort();
      stream.close();
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [visible]);

  const act = useCallback(async (row: DotItem, action: DotAction) => {
    setActionError('');
    setPending(row.id);
    try {
      await postJson('/api/dot/follow', { item: row.id, action, ...(action === 'read' && { revision: row.revision }) });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : '更新关注失败，请重试');
    } finally {
      refreshRef.current();
      setPending('');
    }
  }, []);

  return { briefing, updates, error, actionError, pending, loading, act, refresh: () => refreshRef.current() };
}
