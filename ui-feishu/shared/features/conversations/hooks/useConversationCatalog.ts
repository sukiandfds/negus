import { useCallback, useEffect, useRef, useState } from "react";
import type { useConversationSession } from "./useConversationSession";
import { conversationApi } from "../data/conversationApi";
import type { ProjectInfo, SessionDetail, SessionSummary } from "../model/types";
import type { InitialConversationState } from "../state/initialConversation";
import { readLocalCache } from "../../../shared/state/localCache";
import { readModelCatalog } from "../../models/data/modelCatalogCache";
import { providerIdOf, readModelDefaults, resolveVisibleModel } from "../../models/model/modelDefaults";

interface RemovedSession {
  session: SessionSummary;
  index: number;
  archivedView: boolean;
}

const summaryFields: (keyof SessionSummary)[] = [
  "threadId", "sourceRevision", "source", "title", "updatedAt", "messageCount", "latestUser", "latestAssistant",
  "latestMessage", "archived", "archivable", "conversationKind", "createdBy", "creatorName", "readOnly", "forkedFromId", "cwd",
];
const sameSessionList = (left: SessionSummary[], right: SessionSummary[]) =>
  left.length === right.length && left.every((item, i) => item === right[i]
    || summaryFields.every(field => item[field] === right[i][field]));

export function useConversationCatalog(
  initial: InitialConversationState,
  selection: ReturnType<typeof useConversationSession>,
  currentModel: string,
) {
  const initialArchivedView = new URLSearchParams(window.location.search).get("archived") === "1";
  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>(initialArchivedView ? [] : initial.sessions);
  const [loadingList, setLoadingList] = useState(initialArchivedView || !initial.sessions.length);
  const [initialSyncReady, setInitialSyncReady] = useState(false);
  // FEAT-001: confirmed archive results outrank stale directory associations.
  const [archivedByThread, setArchivedByThread] = useState<Record<string, boolean>>({});
  const [archivedView, setArchivedView] = useState(initialArchivedView);
  const [creating, setCreating] = useState(false);
  const [archiveBusyIds, setArchiveBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const [listError, setListError] = useState("");
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const archivedViewRef = useRef(initialArchivedView);
  const viewCacheRef = useRef(new Map<boolean, SessionSummary[]>());
  const archiveSwitchTimerRef = useRef(0);
  const creatingRef = useRef(new Set<string>());
  const archiveBusyIdsRef = useRef(new Set<string>());
  const listRequestRef = useRef(0);
  const listAbortControllerRef = useRef<AbortController | null>(null);
  const transientSessionsRef = useRef(new Map<string, SessionSummary>());

  const refreshSessions = useCallback(async (initialLoad = false, changedThreadId?: string, reloadSelected = true) => {
    const requestId = ++listRequestRef.current;
    const requestedArchivedView = archivedViewRef.current;
    listAbortControllerRef.current?.abort();
    const controller = new AbortController();
    listAbortControllerRef.current = controller;
    if (initialLoad) setLoadingList(true);
    setListError("");
    try {
      const serverSessions = (await conversationApi.sessions(requestedArchivedView, controller.signal))
        .filter((item) => !archiveBusyIdsRef.current.has(item.threadId));
      if (requestId !== listRequestRef.current || requestedArchivedView !== archivedViewRef.current) return;

      setArchivedByThread(previous => {
        const changed = serverSessions.filter(item => previous[item.threadId] !== Boolean(item.archived));
        return changed.length ? { ...previous, ...Object.fromEntries(changed.map(item => [item.threadId, Boolean(item.archived)])) } : previous;
      });
      for (const { threadId } of serverSessions) transientSessionsRef.current.delete(threadId);
      const transientSessions = archivedViewRef.current
        ? []
        : Array.from(transientSessionsRef.current.values()).reverse();
      const nextSessions = [...transientSessions, ...serverSessions];
      viewCacheRef.current.set(requestedArchivedView, nextSessions);
      if (!sameSessionList(sessionsRef.current, nextSessions)) {
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
      }
      if (requestedArchivedView) {
        if (selection.selectedIdRef.current) selection.clearSelection();
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const requestedId = params.get("thread") || "";
      const currentId = selection.selectedIdRef.current;
      const agentScoped = Boolean(params.get("agent"));
      const nextId = agentScoped || nextSessions.some(item => item.threadId === requestedId)
        ? requestedId || currentId
        : currentId || nextSessions[0]?.threadId || "";
      if (!nextId) {
        if (!agentScoped) selection.clearSelection();
      } else if (nextId !== currentId) await selection.adoptSelection(nextId);
      else if (reloadSelected && (!changedThreadId || changedThreadId === nextId)) await selection.loadSession(nextId);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (requestId !== listRequestRef.current || requestedArchivedView !== archivedViewRef.current) return;
      setListError(reason instanceof Error ? reason.message : String(reason));

    } finally {
      if (listAbortControllerRef.current === controller) listAbortControllerRef.current = null;
      if (!controller.signal.aborted && requestId === listRequestRef.current && requestedArchivedView === archivedViewRef.current) {
        setLoadingList(false);
      }
    }
  }, [selection.adoptSelection, selection.clearSelection, selection.loadSession, selection.selectedIdRef]);

  const updateArchiveQuery = useCallback((archived: boolean) => {
    const params = new URLSearchParams(window.location.search);
    if (archived) params.set("archived", "1");
    else params.delete("archived");
    params.delete("thread");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, []);

  const setArchiveViewMode = useCallback(async (archived: boolean) => {
    if (archived === archivedViewRef.current) return;
    window.clearTimeout(archiveSwitchTimerRef.current);
    listAbortControllerRef.current?.abort();
    ++listRequestRef.current;
    viewCacheRef.current.set(archivedViewRef.current, sessionsRef.current);
    archivedViewRef.current = archived;
    setArchivedView(archived);
    const cached = viewCacheRef.current.get(archived);
    sessionsRef.current = cached || [];
    setSessions(cached || []);
    setLoadingList(!cached);
    setListError("");
    selection.clearSelection();
    updateArchiveQuery(archived);
    archiveSwitchTimerRef.current = window.setTimeout(() => {
      void refreshSessions(!cached, undefined, false);
    }, 180);
  }, [refreshSessions, selection.clearSelection, updateArchiveQuery]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.allSettled([
      conversationApi.project(controller.signal).then(setProject),
      refreshSessions(!initial.sessions.length, undefined, false),
    ]).then(results => {
      if (controller.signal.aborted) return;
      for (const result of results) {
        if (result.status === "rejected") {
          setListError(result.reason instanceof Error ? result.reason.message : String(result.reason));
          break;
        }
      }
      setInitialSyncReady(true);
    });
    return () => controller.abort();
  }, [initial, refreshSessions]);

  const createSession = useCallback(async (projectRoot = "", requestedModel = "", pendingId = "", requestedProviderId = "", preserveComposer = false) => {
    const createKey = pendingId || "new";
    if (creatingRef.current.has(createKey)) {
      if (pendingId && selection.selectedIdRef.current === pendingId) selection.setSessionError("新对话创建失败，请重试");
      return "";
    }
    creatingRef.current.add(createKey);
    setCreating(true);
    setListError("");
    try {
      if (archivedViewRef.current) {
        archivedViewRef.current = false;
        setArchivedView(false);
        sessionsRef.current = [];
        setSessions([]);
        if (selection.selectedIdRef.current !== pendingId) selection.clearSelection();
        updateArchiveQuery(false);
      }
      const preferredModel = readLocalCache("negus-preferred-model-v1", (value): value is string => typeof value === "string");
      const models = readModelCatalog();
      const defaults = readModelDefaults();
      const defaultModel = requestedModel ? "" : resolveVisibleModel(models, defaults, "", "");
      const model = requestedModel || defaultModel || preferredModel || currentModel;
      const catalogEntry = models.find((entry) => entry.model === model);
      const providerId = requestedProviderId || (catalogEntry ? providerIdOf(catalogEntry) : defaults.providerId);
      const created = await conversationApi.create(model, projectRoot, providerId);
      const detail: SessionDetail = { ...created, messages: [] };
      selection.cacheCreatedSession(detail, pendingId);
      transientSessionsRef.current.set(created.threadId, created);
      const stillCurrent = !pendingId || selection.selectedIdRef.current === pendingId;
      if (stillCurrent) {
        selection.setCreatedSession(detail, preserveComposer);
      }
      const nextSessions = [created, ...sessionsRef.current.filter((item) => item.threadId !== created.threadId)];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      return created.threadId;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setListError(message);
      if (pendingId && selection.selectedIdRef.current === pendingId) selection.setSessionError(message);
      return "";
    } finally {
      creatingRef.current.delete(createKey);
      setCreating(creatingRef.current.size > 0);
    }
  }, [currentModel, selection.clearSelection, selection.selectedIdRef, selection.setCreatedSession, selection.setSessionError, updateArchiveQuery]);

  const forkSession = useCallback(async (threadId: string, lastTurnId: string, preserveComposer = false) => {
    setListError("");
    try {
      const result = await conversationApi.fork(threadId, lastTurnId);
      const created = result.session;
      const detail: SessionDetail = { ...created, archived: false, messages: [] };
      selection.cacheCreatedSession(detail);
      transientSessionsRef.current.set(created.threadId, created);
      archivedViewRef.current = false;
      setArchivedView(false);
      updateArchiveQuery(false);
      const nextSessions = [created, ...sessionsRef.current.filter((item) => item.threadId !== created.threadId)];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      selection.setCreatedSession(detail, preserveComposer);
      await selection.loadSession(created.threadId);
      return true;
    } catch (reason) {
      setListError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  }, [selection.loadSession, selection.setCreatedSession, updateArchiveQuery]);

  const beginArchiveOperation = useCallback((threadId: string) => {
    if (archiveBusyIdsRef.current.has(threadId)) return false;
    const next = new Set(archiveBusyIdsRef.current);
    next.add(threadId);
    archiveBusyIdsRef.current = next;
    setArchiveBusyIds(next);
    return true;
  }, []);

  const finishArchiveOperation = useCallback((threadId: string) => {
    const next = new Set(archiveBusyIdsRef.current);
    next.delete(threadId);
    archiveBusyIdsRef.current = next;
    setArchiveBusyIds(next);
  }, []);

  const removeSessionOptimistically = useCallback((threadId: string): RemovedSession | null => {
    selection.store.cancelContextNotification(threadId);
    const index = sessionsRef.current.findIndex((item) => item.threadId === threadId);
    if (index < 0) return null;
    const removed = { session: sessionsRef.current[index], index, archivedView: archivedViewRef.current };
    const next = sessionsRef.current.filter((item) => item.threadId !== threadId);
    sessionsRef.current = next;
    setSessions(next);
    return removed;
  }, [selection.store.cancelContextNotification]);

  const restoreRemovedSession = useCallback((removed: RemovedSession | null) => {
    if (!removed || removed.archivedView !== archivedViewRef.current) return;
    if (sessionsRef.current.some((item) => item.threadId === removed.session.threadId)) return;
    const next = [...sessionsRef.current];
    next.splice(Math.min(removed.index, next.length), 0, removed.session);
    sessionsRef.current = next;
    setSessions(next);
  }, []);

  const setSessionArchived = useCallback(async (threadId: string, archived: boolean) => {
    if (!beginArchiveOperation(threadId)) return false;
    const cancelListRead = () => {
      listAbortControllerRef.current?.abort();
      ++listRequestRef.current;
    };
    cancelListRead();
    let removed: RemovedSession | null = null;
    setListError("");
    try {
      const submit = archived ? conversationApi.archive : conversationApi.unarchive;
      let failed = false;
      const result = submit(threadId).then(() => null, reason => {
        failed = true;
        return { reason };
      });
      // Keep the icon visible briefly. A fast rejection should never hide the row.
      await new Promise(resolve => window.setTimeout(resolve, 110));
      if (!failed) {
        removed = removeSessionOptimistically(threadId);
        setArchivedByThread(previous => ({ ...previous, [threadId]: archived }));
      }
      const reply = await result;
      if (reply) throw reply.reason;
      cancelListRead();
      selection.store.setArchived(threadId, archived);
      setArchivedByThread(previous => ({ ...previous, [threadId]: archived }));
      if (archived) {
        window.dispatchEvent(new CustomEvent("negus:conversation-archived", { detail: { threadId } }));
        transientSessionsRef.current.delete(threadId);
      }
      viewCacheRef.current.delete(archived);
      if (selection.selectedIdRef.current === threadId) selection.clearSelection();
      return true;
    } catch (reason) {
      restoreRemovedSession(removed);
      setArchivedByThread(previous => ({ ...previous, [threadId]: !archived }));
      setListError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      finishArchiveOperation(threadId);
    }
  }, [beginArchiveOperation, finishArchiveOperation, removeSessionOptimistically, restoreRemovedSession, selection.store, selection.clearSelection, selection.selectedIdRef]);

  const archiveSession = useCallback((id: string) => setSessionArchived(id, true), [setSessionArchived]);
  const unarchiveSession = useCallback((id: string) => setSessionArchived(id, false), [setSessionArchived]);

  useEffect(() => () => {
    window.clearTimeout(archiveSwitchTimerRef.current);
    listAbortControllerRef.current?.abort();
  }, []);

  const updateSessionSummary = useCallback((summary: Pick<SessionSummary, "threadId"> & Partial<SessionSummary>) => {
    listAbortControllerRef.current?.abort();
    ++listRequestRef.current;
    setLoadingList(false);
    const update = (items: SessionSummary[]) => items.map(item => item.threadId === summary.threadId ? { ...item, ...summary } : item);
    sessionsRef.current = update(sessionsRef.current);
    setSessions(sessionsRef.current);
    if (transientSessionsRef.current.has(summary.threadId)) transientSessionsRef.current.set(summary.threadId, { ...transientSessionsRef.current.get(summary.threadId)!, ...summary });
    for (const [key, items] of viewCacheRef.current) viewCacheRef.current.set(key, update(items));
  }, []);

  return {
    updateSessionSummary,
    project,
    sessions,
    archivedView,
    loadingList,
    initialSyncReady,
    creating,
    archiveBusyIds,
    archivedByThread,
    listError,
    refreshSessions,
    setArchiveViewMode,
    createSession,
    forkSession,
    archiveSession,
    unarchiveSession,
  };
}
