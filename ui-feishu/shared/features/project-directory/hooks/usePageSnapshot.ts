import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { HttpError } from '../../../shared/api/http';
import type { Conversation, ConversationState, DirectoryState } from '../model/workspaceTypes';
import type { GroupRoom } from '../../group-chat/model/types';
import { mergeListRow, PAGE_SIZE, PREVIEW_SIZE, readHistoryCache, writeConversationSnapshot } from '../../conversations/data/conversationSnapshot';
import { isPendingThread } from '../../conversations/model/pendingThread';
import { terminalExecution } from '../../conversations/state/conversationStore';
import { buildConversationDirectory, byLatest, mergeDirectoryProjects, snapshotStatusByThread } from '../model/conversationDirectory';
import { pinStore } from '../data/conversationPins';
import { pinKey } from './usePinnedConversations';

const emptyBodies: ConversationState["cachedSessions"] = new Map();

export function usePageSnapshot(c: ConversationState, directory: DirectoryState, rooms: GroupRoom[], roomId: string, desktopId: string) {
  const store = c.store;
  const pins = useSyncExternalStore(pinStore.subscribe, pinStore.get);
  const [firstBatch, setFirstBatch] = useState(false);
  const [initialList] = useState(() => ({ sessions: c.sessions, projects: directory.projects, rooms }));
  const listRows = useRef(initialList.sessions);
  const [shown, setShown] = useState(() => ({ projects: directory.projects, project: c.project, committed: false }));
  const observed = useRef(new Map<string, string[]>());
  const reads = useRef(new Map<string, { abort: AbortController; limit: number }>());
  const [syncing, setSyncing] = useState(true);
  const [wakeVersion, wake] = useState(0);
  const prioritized = useRef(new Set<string>());
  prioritized.current = new Set([roomId ? '' : c.selectedId, desktopId]);
  const cancelReads = () => {
    for (const read of reads.current.values()) read.abort.abort();
    reads.current.clear();
  };
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState !== 'visible') return;
      for (const id of store.errors.keys()) observed.current.delete(id);
      wake(v => v + 1);
    };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      cancelReads();
    };
  }, [store]);
  useEffect(() => {
    cancelReads();
    observed.current.clear();
  }, [c.archivedView]);
  useEffect(() => {
    const id = c.historyEdit?.threadId;
    if (!id) return;
    reads.current.get(id)?.abort.abort();
    reads.current.delete(id);
    observed.current.delete(id);
  }, [c.historyEdit]);

  const revisionKey = JSON.stringify([...store.bodyRevisions]);
  useEffect(() => {
    if (c.initialSyncReady && !directory.loading) setShown(previous => ({
      projects: mergeDirectoryProjects(previous.projects, directory.projects), project: c.project, committed: true,
    }));
  }, [c.initialSyncReady, directory.loading, directory.projects, c.project]);

  // Opening a thread must restore its body even when a prefetch already owns the request.
  useEffect(() => {
    for (const id of prioritized.current) {
      if (!id || isPendingThread(id)) continue;
      const cached = store.committed.get(id)?.session;
      if (cached && !store.previewOnly.has(id)) continue;
      const revision = store.revisions.get(id) || 0;
      for (const preview of cached ? [false] : [true, false]) {
        void readHistoryCache(id, preview).then(entry => {
          if (entry && prioritized.current.has(id)) store.restoreHistory(id, entry.session, entry.partial, revision);
        });
      }
    }
  }, [store, c.selectedId, roomId, desktopId]);

  useEffect(() => {
    const ready = c.initialSyncReady && !directory.loading;
    const rows: Conversation[] = buildConversationDirectory(directory, c.sessions, c.archivedView, undefined, c.archivedByThread).all
      .filter(row => row.threadId && !row.pending && !isPendingThread(row.threadId));
    for (const id of prioritized.current) if (id && !isPendingThread(id) && !rows.some(row => row.threadId === id)) {
      rows.push({ id, threadId: id, name: '', subtitle: '' });
    }
    rows.sort(byLatest);
    const ids = new Set(rows.map(row => row.threadId || row.id));
    for (const id of store.errors.keys()) if (!ids.has(id)) {
      store.errors.delete(id);
      store.readErrorStatus.delete(id);
    }
    for (const [id, read] of reads.current) {
      if (ids.has(id)) continue;
      read.abort.abort();
      reads.current.delete(id);
    }
    const candidates = rows.flatMap((row, index) => {
      const id = row.threadId || row.id;
      const selected = prioritized.current.has(id);
      if (!selected && !ready) return [];
      const full = selected || (!c.archivedView && (index < PAGE_SIZE || Boolean(pins.times[pinKey(row)])));
      const limit = full ? PAGE_SIZE : PREVIEW_SIZE;
      const bodyRevision = store.bodyRevisions.get(id) || 0;
      const signatureFor = (version?: string) => JSON.stringify([limit, bodyRevision,
        version || [row.session?.messageCount, row.time, row.preview]]);
      const signature = signatureFor(row.session?.sourceRevision);
      if (observed.current.get(id)?.includes(signature)) return [];
      const cached = store.committed.get(id)?.session;
      if (!full && !observed.current.has(id) && !store.dirty.has(id) && cached?.sourceRevision
        && cached.sourceRevision === row.session?.sourceRevision && cached.updatedAt === row.session?.updatedAt) {
        observed.current.set(id, [signature]);
        return [];
      }
      return [{ id, selected, limit, signature, signatureFor, conversationId: row.conversationId || undefined }];
    });
    // Promote a newly opened preview immediately. Other conversations share four slots.
    candidates.sort((a, b) => Number(b.selected) - Number(a.selected) || b.limit - a.limit);
    const waiting = candidates.some(entry => entry.limit === PAGE_SIZE)
      || [...reads.current.values()].some(read => read.limit === PAGE_SIZE);
    setSyncing(!ready || waiting);
    if (ready && !c.archivedView && !waiting) setFirstBatch(true);
    for (const entry of candidates) {
      const { id, selected, limit, signature, signatureFor, conversationId } = entry;
      const pending = reads.current.get(id);
      if (pending && pending.limit >= limit) continue;
      if (!selected && reads.current.size >= 4) break;
      pending?.abort.abort();
      const abort = new AbortController();
      reads.current.set(id, { abort, limit });
      const signal = abort.signal;
      const revision = store.revisions.get(id) || 0;
      const load = async () => {
        const cached = store.committed.get(id)?.session;
        const expand = limit === PAGE_SIZE && store.previewOnly.has(id);
        const version = !expand && !store.freshBodies.has(id) ? cached?.sourceRevision || '' : '';
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await store.read(id, version, signal, conversationId, limit);
            if (signal.aborted) return;
            // The directory may catch up after this request has already read the new version.
            const received = result.session?.sourceRevision;
            observed.current.set(id, received ? [signature, signatureFor(received)] : [signature]);
            const changed = store.commit(id, result, revision, limit);
            if (changed) store.notify();
            return;
          } catch (error) {
            const transient = error instanceof TypeError || (error instanceof HttpError
              && (error.status === 409 || error.status === 408 || error.status >= 500));
            if (!transient || attempt >= 3 || signal.aborted || !prioritized.current.has(id)) throw error;
            await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
            if (signal.aborted) return;
          }
        }
      };
      void load().catch(error => {
        if (signal.aborted) return;
        observed.current.set(id, [signature]);
        store.finish(id, error instanceof Error ? error.message : String(error), error instanceof HttpError ? error.status : undefined);
        store.notify();
      }).finally(() => {
        if (reads.current.get(id)?.abort !== abort) return;
        reads.current.delete(id);
        wake(v => v + 1);
      });
    }
  }, [revisionKey, wakeVersion, c.initialSyncReady, directory.loading, directory.projects, c.sessions,
    c.selectedId, c.archivedView, c.historyEdit, c.archivedByThread, roomId, desktopId, pins, store]);

  const selected = store.get(c.selectedId, false), summary = c.sessions.find(item => item.threadId === c.selectedId);
  const session = selected.session && summary
    && (selected.session.title !== summary.title || selected.session.updatedAt !== summary.updatedAt)
    ? { ...selected.session, title: summary.title || selected.session.title, updatedAt: summary.updatedAt || selected.session.updatedAt } : selected.session;
  // FEAT-001: execution events render immediately, independently of history reads.
  const statusByThread = snapshotStatusByThread(store, c.selectedId, shown.projects);
  const executionStatus = statusByThread[c.selectedId] || store.get(c.selectedId).executionStatus;
  useEffect(() => {
    // The same authoritative terminal also clears the state used by send/queue controls.
    for (const [id, status] of Object.entries(statusByThread)) {
      if (terminalExecution(status) && store.get(id).executionStatus.active) store.update(id, { executionStatus: status });
    }
  }, [store, shown.projects, store.getSnapshot()]);
  const states = [...store.committed];
  const showBatch = firstBatch || c.archivedView;
  const displayProjects = showBatch ? shown.projects : initialList.projects;
  const summaries = useMemo(() => {
    if (!showBatch) return initialList.sessions;
    const previous = new Map(listRows.current.map(row => [row.threadId, row]));
    return buildConversationDirectory({ ...directory, projects: displayProjects }, c.sessions,
      c.archivedView, c.cachedSessions, c.archivedByThread).all.flatMap(row => {
      if (!row.session || row.pending || isPendingThread(row.session.threadId)) return [];
      const { messages: _messages, sourceSignature: _signature, ...summary } = row.session as NonNullable<typeof session>;
      return [mergeListRow({ ...summary, directoryProjectId: row.projectId || summary.directoryProjectId },
        previous.get(summary.threadId))];
    });
  }, [showBatch, initialList, displayProjects, c.sessions, c.archivedView, c.cachedSessions, c.archivedByThread]);
  const display = { ...c, ...selected, queueItems: c.queueItems, session, executionStatus, goal: c.goal, userInputRequest: c.userInputRequest,
    streamingText: executionStatus.streamingText || '', commentaryText: executionStatus.commentary || '',
    syncing,
    sessions: summaries,
    cachedSessions: showBatch ? c.cachedSessions : emptyBodies,
    project: shown.project,
    sessionError: store.errors.get(c.selectedId) || c.sessionError,
    listError: c.listError || (store.errors.size ? `${store.errors.size} 个对话同步失败，保留已有内容；可刷新重试。` : ''),
    loadingSession: c.loadingSession || Boolean(c.selectedId && !isPendingThread(c.selectedId) && !store.committed.get(c.selectedId)?.session && !session?.messages.length && !store.errors.has(c.selectedId)),
    refresh: () => {
      cancelReads(); observed.current.clear();
      wake(value => value + 1);
      return c.refresh();
    } };
  useEffect(() => {
    if (c.archivedView) return;
    const saveList = firstBatch && shown.committed && c.initialSyncReady && !directory.loading && !isPendingThread(c.selectedId);
    if (saveList) listRows.current = summaries;
    writeConversationSnapshot({ saveList, selectedId: c.selectedId, sessions: summaries, cachedSessions: c.cachedSessions,
      projects: shown.projects, pins, rooms, partial: store.previewOnly,
      presentation: Object.fromEntries(states.map(([id, { session: _session, ...view }]) => [id, { ...view, visibleModel: '', visibleEffort: '', streamingText: '', commentaryText: '' }])) });
  }, [firstBatch, shown, pins, rooms, c.archivedView, c.initialSyncReady, directory.loading, c.sessions, c.selectedId, store.getPersistSnapshot()]);
  return { committed: shown.committed, conversations: { ...display, cachedSessions: c.cachedSessions },
    list: { ready: showBatch, conversations: display, rooms: showBatch ? rooms : initialList.rooms },
    directory: { ...directory, projects: displayProjects,
    statusByThread,
    contextByThread: Object.fromEntries(states.map(([id, view]) => [id, view.contextStatus.phase])),
    contextTimeByThread: Object.fromEntries(states.map(([id, view]) => [id, view.contextStatus.compactionUpdatedAt])),
    goalByThread: Object.fromEntries(states.map(([id, view]) => [id, view.goal])) } };
}
