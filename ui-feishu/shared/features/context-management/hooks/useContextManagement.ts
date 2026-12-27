import { useCallback, useRef } from "react";
import { contextApi } from "../data/contextApi";
import type { ContextStatus } from "../model/types";

import type { ConversationStore } from "../../conversations/state/conversationStore";

export const emptyStatus = (threadId: string): ContextStatus => ({
  type: "context_status",
  threadId,
  model: "",
  reasoningEffort: "",
  usedTokens: null,
  contextWindow: null,
  percentage: null,
  autoCompactThreshold: 80,
  phase: "idle",
  message: "",
  updatedAt: null,
});

export function useContextManagement(threadId: string, store: ConversationStore) {
  const activeThread = useRef(threadId);
  activeThread.current = threadId;
  const submittedChoices = useRef(new Map<string, { model: string; reasoningEffort: string }>());
  // Before the first read, runtime events live in the remote layer so that read's saved settings replace them.
  const status = store.get(threadId, !store.synced.has(threadId)).contextStatus;
  const setStatus = useCallback((value: ContextStatus | ((current: ContextStatus) => ContextStatus)) => {
    const next = typeof value === 'function' ? value(store.get(threadId).contextStatus) : value;
    store.update(threadId, { contextStatus: next });
  }, [store, threadId]);
  const refresh = useCallback(async (_signal?: AbortSignal) => {
    await store.request(threadId);
    return store.get(threadId).contextStatus;
  }, [store, threadId]);
  const handleEvent = useCallback((event: ContextStatus) => {
    const current = store.get(event.threadId, !store.synced.has(event.threadId)).contextStatus;
    const newerCompaction = event.compactionRevision != null && event.compactionRevision > (current.compactionRevision ?? -1);
    if (event.compactionRevision != null && current.compactionRevision != null && event.compactionRevision < current.compactionRevision) return;
    if (!newerCompaction && ['completed', 'failed'].includes(current.phase) && ['queued', 'compacting'].includes(event.phase)) return;
    if (!newerCompaction && current.updatedAt && event.updatedAt && Date.parse(event.updatedAt) < Date.parse(current.updatedAt)) return;
    event = { ...event,
      lastSuccessfulSettings: event.lastSuccessfulSettings === undefined ? current.lastSuccessfulSettings : event.lastSuccessfulSettings,
      compactionRevision: event.compactionRevision ?? current.compactionRevision,
      usageSourceRevision: current.usageSourceRevision };
    const keepSettings = Boolean(current.selectedSettings || store.synced.has(event.threadId) || store.modelChoices.has(event.threadId));
    const completed = event.phase === "completed" && current.phase !== "completed";
    if (completed) store.invalidate(event.threadId, false);
    store.update(event.threadId, { contextStatus: keepSettings
      ? { ...event, model: current.model, reasoningEffort: current.reasoningEffort, selectedSettings: current.selectedSettings } : event }, !keepSettings, current.phase === event.phase && current.message === event.message);
  }, [store]);

  const applyModelSettings = useCallback((changedThreadId: string, settings: { model: string; reasoningEffort: string; committed?: boolean }) => {
    const current = store.get(changedThreadId).contextStatus;
    const { committed, ...visible } = settings;
    if (committed) store.modelChoices.delete(changedThreadId);
    else store.modelChoices.set(changedThreadId, visible);
    const modelChanged = Boolean(visible.model && current.model && visible.model !== current.model);
    store.update(changedThreadId, { contextStatus: { ...current, ...visible,
      selectedSettings: { model: visible.model, reasoningEffort: visible.reasoningEffort },
      ...(modelChanged ? { usedTokens: null, contextWindow: null, percentage: null, usageSourceRevision: undefined } : {}), updatedAt: new Date().toISOString() } });
  }, [store]);

  const compact = useCallback(async () => {
    const previous = store.get(threadId).contextStatus;
    if (!threadId || ["queued", "compacting"].includes(previous.phase)) return false;
    try {
      handleEvent(await contextApi.compact(threadId));
      return true;
    } catch (reason) {
      const current = store.get(threadId).contextStatus;
      if (current.compactionRevision === previous.compactionRevision) {
        setStatus({ ...current, phase: "failed", message: reason instanceof Error ? reason.message : String(reason) });
      }
      return false;
    }
  }, [store, threadId, setStatus, handleEvent]);

  const setThreshold = useCallback(async (threshold: number | null) => {
    if (!threadId) return false;
    handleEvent(await contextApi.setThreshold(threadId, threshold));
    return true;
  }, [threadId, handleEvent]);

  const markSubmitted = useCallback((id: string, settings: { model: string; reasoningEffort: string }) => { submittedChoices.current.set(id, settings); }, []);
  const completeSettings = useCallback((id: string) => {
    const sent = submittedChoices.current.get(id);
    const choice = store.modelChoices.get(id);
    if (sent && choice?.model === sent.model && choice?.reasoningEffort === sent.reasoningEffort) store.modelChoices.delete(id);
    submittedChoices.current.delete(id);
    if (activeThread.current === id) void refresh();
  }, [refresh]);
  return { status, ready: !threadId || store.synced.has(threadId), handleEvent, compact, setThreshold, refresh, applyModelSettings, markSubmitted, completeSettings };
}
