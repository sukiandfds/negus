import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { conversationApi } from '../data/conversationApi';
import type { SessionMessage } from '../model/types';
import { parseMessageLink } from '../../../../../windows/server/conversations/links.mjs';

function subscribe(update: () => void) {
  window.addEventListener('popstate', update);
  window.addEventListener('negus:navigate', update);
  return () => {
    window.removeEventListener('popstate', update);
    window.removeEventListener('negus:navigate', update);
  };
}
const search = () => location.search;

export function useMessageLocation(thread: string, messages: SessionMessage[], root: RefObject<HTMLDivElement | null>, follow: RefObject<boolean>) {
  const query = useSyncExternalStore(subscribe, search);
  const params = new URLSearchParams(query);
  const requested = thread && params.get('thread') === thread && params.has('message');
  let id = '';
  if (requested) {
    try { id = parseMessageLink('/' + query).messageId; } catch { /* show invalid link below */ }
  }
  const key = requested ? JSON.stringify([thread, id, params.get('archived'), params.get('conversation')]) : '';

  const [result, setResult] = useState<{key: string; message?: SessionMessage}>();
  const current = key && result?.key === key ? result : undefined;
  const positioned = useRef<number | null>(null);
  useLayoutEffect(() => {
    positioned.current = null;
    setResult(undefined);
    if (key) follow.current = false;
  }, [key, follow]);
  useLayoutEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    void conversationApi.message(thread, id, signal).then(session => {
      if (!signal.aborted) setResult({key, message: session?.threadId === thread ? session.messages.find(m => m.id === id) : undefined});
    }).catch(() => { if (!signal.aborted) setResult({key}); });
    return () => controller.abort();
  }, [thread, key, id]);
  const ready = !!current?.message;
  // A cached row identifies the slot, never the current body.
  const rows = id ? messages.filter(message => message.id !== id) : messages;
  const index = messages.findIndex(message => message.id === id);
  if (current?.message) rows.splice(Math.max(0, index), 0, current.message);
  useLayoutEffect(() => {
    const container = root.current;
    if (!ready || !container) return;
    const target = container.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
    if (!target) return;
    follow.current = false;
    const rect = target.getBoundingClientRect();
    container.scrollTop += rect.top - container.getBoundingClientRect().top + (rect.height - container.clientHeight) / 2;
    positioned.current = container.scrollTop;
  }, [key, ready, id, root, follow]);
  return { key, positioned, rows, error: requested && (!id || (current && !current.message)) };
}
