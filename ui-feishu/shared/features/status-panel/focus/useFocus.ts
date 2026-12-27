import type { GoalFields as Fields } from '../../../../../windows/server/status-panel/focus-fields.mjs';
import type { ConversationStore } from '../../conversations/state/conversationStore';
import { useEffect, useState } from 'react';
import { fetchJson, postJson } from '../../../shared/api/http';
import { usePanelSignal } from '../panelCache';

export type Context = { thread: string; conversationId?: string };
export type Goal = Fields & { id: string; ended: boolean; source: string; at: string };
export type Focus = { threadId: string; revision: number; currentId: string; goals: Goal[] };
type Item = { id: string; kind: 'future' | 'idea' | 'other'; text: string; source: string; at: string };
export type DayRow = {
  id: string; day: string; threadId: string; conversationId?: string; agentId?: string; title: string;
  goals: Goal[]; items: Item[]; topics: { id: string; title: string; summary: string; at: string }[];
};

function useFocusData({thread,conversationId='',store}:Context & {store:ConversationStore}) {
  const signal = usePanelSignal(thread, 'topics');
  const url = '/api/session/status-panel?' + new URLSearchParams({ section:'focus', threadId: thread, conversationId });
  const [error, setError] = useState('');
  const snapshot = store.committed.get(thread)?.focus;
  const data = snapshot?.threadId === thread ? snapshot : undefined;
  const accept = (next: Focus) => {
    if (next.threadId !== thread || next.revision <= (store.get(thread, false).focus?.revision ?? -1)) return;
    const { threadId, revision, currentId, goals } = next;
    store.update(thread, { focus: { threadId, revision, currentId, goals } });
  };
  const legacy = !data && store.synced.has(thread);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    // Initial page and IndexedDB restores already own the first frame. Only legacy
    // entries, explicit retries and subsequent topic events need a separate read.
    if (!legacy && !signal && !retry) return;
    const controller = new AbortController();
    fetchJson<Focus>(url, controller.signal).then(result => {
      if (!controller.signal.aborted) { accept(result); setError(''); }
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [url, signal, retry, legacy]);
  return { url, data, accept, error, reload: () => refresh(n => n + 1) };
}

export function useFocus(context: Context & { store: ConversationStore }) {
  const { data, accept, url, error, reload } = useFocusData(context);
  const [busy, wait] = useState(false), [failure, fail] = useState('');
  const goals = data?.goals || [];
  async function change(action: 'switch' | 'edit' | 'end' | 'resume' | 'create', id?: string, goal?: Fields, revision = data?.revision) {
    if (busy) return false;
    wait(true); fail('');
    try {
      const next = await postJson<Focus>(url, { action, revision, id, goal });
      accept(next);
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : '目标保存失败，请重试');
      reload();
      return false;
    } finally { wait(false); }
  }
  return { goals, current: goals.find(g => g.id === data?.currentId), revision: data?.revision, busy, change,
    reload, error: failure, loadError: error, clearFailure: () => fail('') };
}
