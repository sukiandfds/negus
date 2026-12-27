import { executionOrder, newerExecution, terminalExecution, withStreamingStatus } from "./executionOrder";
export { newerExecution, terminalExecution } from "./executionOrder";
import { isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
import { PAGE_SIZE, PREVIEW_SIZE } from "../data/conversationSnapshot";
import { historyReadIsStale } from "./historyMerge.ts";
import { goalCompletionKey } from '../../goals/model/types';
import type { ConversationPresentation, SessionDetail, SessionMessage } from '../model/types';
import type { InitialConversationState } from './initialConversation';
import { idleStatus } from '../../execution/hooks/useCodexExecution';
import { emptyStatus } from '../../context-management/hooks/useContextManagement';
import { conversationApi, type ConversationRead } from '../data/conversationApi';
import { mergeMessageList, mergePendingOptimisticMessages, mergeSessionRefresh, sameSubmission } from './conversationMerge';
import { createOptimisticMessage, queuedTranscriptMessage } from './optimisticMessage';

export type ThreadSnapshot = Pick<ConversationPresentation, 'executionStatus' | 'contextStatus' | 'focus' | 'goal' | 'queueItems' | 'userInputRequest'> & {
  session: SessionDetail | null;
};
type Patch = Partial<ThreadSnapshot>;
const persistedPending = (messages: SessionMessage[]) => JSON.stringify(messages.filter(message => isOptimisticId(message.id)
  && (message.deliveryState === 'failed' || message.deliveryState === 'occupied' || message.deliveryState === 'pending')));
const signature = (value: unknown, omitStream = false) => JSON.stringify(value,
  function (this: { phase?: string; type?: string; id?: string }, key, field) {
    return ['updatedAt', 'lastProbeAt', 'lastEventAt', 'eventEpoch', 'eventSeq', 'durationMs'].includes(key)
      || (omitStream && (['streamingItemId', 'streamingText', 'commentary'].includes(key)
        || (key === 'detail' && this.phase === 'working' && (this.type === 'execution_status' || this.id === 'reasoning-current')))) ? undefined : field;
  });
const refreshSession = (current: SessionDetail, incoming: SessionDetail) => {
  if (incoming.messages.some(message => !message.createdAt)) {
    // A record without its own time keeps the time already shown beside the bubble.
    const times = new Map(current.messages.map(message => [message.id, message.createdAt]));
    incoming = { ...incoming, messages: incoming.messages.map(message => message.createdAt ? message
      : { ...message, createdAt: times.get(message.id) }) };
  }
  // A complete read replaces the tail, including deletions. Only keep history before an overlapping page.
  if (!incoming.hasMore) return incoming;
  const first = current.messages.findIndex(message => message.id === incoming.messages[0]?.id);
  if (first < 1) return incoming;
  const merged = mergeSessionRefresh({ ...current, messages: current.messages.slice(0, first + 1) }, incoming);
  return merged.messages.length > incoming.messages.length ? { ...merged, hasMore: current.hasMore,
    nextBefore: current.nextBefore, nextCursor: current.nextCursor } : merged;
};

// FEAT-001: one committed record per thread; events and local sends are overlays, never a second cache.
export class ConversationStore {
  committed = new Map<string, ThreadSnapshot>();
  live = new Map<string, Patch>();
  private completedMessages = new Map<string, SessionMessage[]>();
  private presentedSessions = new WeakMap<SessionDetail, {
    completed?: SessionMessage[];
    pending?: SessionMessage[];
    session: SessionDetail;
  }>();
  clearCompletedMessages = (id: string) => { this.completedMessages.delete(id); };
  completeMessage = (id: string, message: SessionMessage) => {
    this.completedMessages.set(id, mergeMessageList(this.completedMessages.get(id) || [], message));
    ++this.persistVersion;
    this.notify();
  };
  localPending = new Map<string, SessionMessage[]>();
  sendingQueue = new Map<string, string>();
  private acceptedSubmissions = new Set<string>();
  private rememberAccepted = (id: string, submissionId: string) => {
    this.acceptedSubmissions.add(JSON.stringify([id, submissionId]));
    if (this.acceptedSubmissions.size > 500) this.acceptedSubmissions.delete(this.acceptedSubmissions.values().next().value!);
  };
  private queueDispatches = new Map<string, { thread: string; original: string; dispatched: string }>();
  queueRowIds = (thread: string) => {
    const rows = new Map<string, string>();
    for (const link of this.queueDispatches.values()) {
      if (link.thread === thread) rows.set(link.dispatched, link.original);
    }
    return rows;
  };
  linkQueuedMessage = (id: string, queueSubmissionId: string, submissionId: string) => {
    this.queueDispatches.set(JSON.stringify([id, queueSubmissionId]), { thread: id, original: queueSubmissionId, dispatched: submissionId });
    if (this.queueDispatches.size > 500) this.queueDispatches.delete(this.queueDispatches.keys().next().value!);
  };
  private rememberQueue = (id: string, items: ThreadSnapshot['queueItems'], snapshot = false) => {
    for (const item of items) {
      if (item.dispatchSubmissionId && (!snapshot || !this.queueDispatches.has(JSON.stringify([id, item.submissionId])))) this.linkQueuedMessage(id, item.submissionId, item.dispatchSubmissionId);
      const dispatchId = this.queueDispatches.get(JSON.stringify([id, item.submissionId]))?.dispatched;
      if (dispatchId && this.acceptedSubmissions.has(JSON.stringify([id, dispatchId]))) this.addMessage(id, queuedTranscriptMessage(item, dispatchId));
    }
  };
  private visibleQueue = (id: string, items: ThreadSnapshot['queueItems']) => items.flatMap(item => {
    const key = JSON.stringify([id, item.submissionId]);
    const dispatchSubmissionId = this.queueDispatches.get(key)?.dispatched || item.dispatchSubmissionId;
    if (this.acceptedSubmissions.has(JSON.stringify([id, dispatchSubmissionId || '']))) this.rememberAccepted(id, item.submissionId);
    if (this.acceptedSubmissions.has(key)) return [];
    return [{ ...item, dispatchSubmissionId }];
  });
  modelChoices = new Map<string, { model: string; reasoningEffort: string }>();
  revisions = new Map<string, number>();
  bodyRevisions = new Map<string, number>();
  cancelContextNotification = (id: string) => {
    clearTimeout(this.contextNotifications.get(id));
    this.contextNotifications.delete(id);
  };
  private contextNotifications = new Map<string, ReturnType<typeof setTimeout>>();
  synced = new Set<string>();
  dirty = new Set<string>();
  errors = new Map<string, string>();
  readErrorStatus = new Map<string, number>();
  dismissedGoals = new Map<string, string>();
  previewOnly = new Set<string>();
  private fieldRevisions = new Map<string, Partial<Record<keyof ThreadSnapshot, number>>>();
  private eventSequences = new Map<string, { epoch: string; seq: number; retired: Set<string> }>();
  acceptEvent = (event: { type: string; threadId?: string; eventEpoch?: string; eventSeq?: number }) => {
    if (!event.eventEpoch || !event.eventSeq) return true;
    const key = `${event.threadId || ''}:${['execution_status', 'assistant_delta', 'assistant_commentary'].includes(event.type) ? 'execution' : event.type}`;
    const previous = this.eventSequences.get(key);
    if (previous?.epoch === event.eventEpoch && event.eventSeq <= previous.seq) return false;
    if (previous?.retired.has(event.eventEpoch)) return false;
    const retired = previous?.retired || new Set<string>();
    if (previous && previous.epoch !== event.eventEpoch) retired.add(previous.epoch);
    this.eventSequences.set(key, { epoch: event.eventEpoch, seq: event.eventSeq, retired });
    return true;
  };
  private listeners = new Set<() => void>();
  private version = 0;
  private persistVersion = 0;
  private reads = new Map<string, { signal: AbortSignal; promise: Promise<ThreadSnapshot>; limit?: number }>();
  private readBodies = new WeakMap<ThreadSnapshot, SessionDetail>();
  private waiters = new Map<string, ((success: boolean) => void)[]>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.version;
  getPersistSnapshot = () => this.persistVersion;
  notify = () => { ++this.version; this.listeners.forEach(listener => listener()); };

  constructor(initial: InitialConversationState) {
    for (const id of initial.partialSessionIds) this.previewOnly.add(id);
    for (const detail of initial.cachedSessions) {
      const pending = detail.messages.filter(message => isOptimisticId(message.id));
      if (pending.length) this.localPending.set(detail.threadId, pending);
      const view = initial.presentation?.[detail.threadId];
      this.committed.set(detail.threadId, { ...this.empty(detail.threadId),
        executionStatus: { ...idleStatus(detail.threadId), ...view?.executionStatus },
        contextStatus: { ...emptyStatus(detail.threadId), ...view?.contextStatus },
        focus: view?.focus, goal: view?.goal || null, queueItems: view?.queueItems || [], userInputRequest: view?.userInputRequest || null,
        session: { ...detail, messages: detail.messages.filter(message => !isOptimisticId(message.id)) } });
    }
  }
  empty = (id: string): ThreadSnapshot => ({ session: null, executionStatus: idleStatus(id), contextStatus: emptyStatus(id),
    goal: null, queueItems: [], userInputRequest: null });
  get = (id: string, includeLive = true): ThreadSnapshot => {
    const value = { ...(this.committed.get(id) || this.empty(id)), ...(includeLive ? this.live.get(id) : {}) };
    const choice = this.modelChoices.get(id);
    if (choice) value.contextStatus = { ...value.contextStatus, ...choice };
    if (!value.session && id) value.session = { threadId: id, source: 'codex', title: '', updatedAt: '', messageCount: null,
      latestUser: '', latestAssistant: '', messages: [] };
    const completed = this.completedMessages.get(id);
    const pending = this.localPending.get(id);
    const base = value.session;
    if (base && (completed?.length || pending?.length)) {
      // Presentation reads share the result until the committed body or either
      // overlay changes. Message identity and ordering still use the same merge.
      const cached = this.presentedSessions.get(base);
      if (cached && cached.completed === completed && cached.pending === pending) value.session = cached.session;
      else {
        const body = completed?.length ? { ...base, messages: mergeMessageList(completed, base.messages) } : base;
        value.session = pending?.length ? mergePendingOptimisticMessages(body, pending) : body;
        this.presentedSessions.set(base, { completed, pending, session: value.session });
      }
    }
    value.queueItems = this.visibleQueue(id, value.queueItems).map(item => {
      const sentAt = this.sendingQueue.get(JSON.stringify([id, item.id]));
      const dispatch = sentAt ? this.live.get(id)?.queueItems?.find(queued => queued.id === item.id) : undefined;
      return sentAt && item.state === 'pending' ? { ...item, state: 'dispatching' as const,
        dispatchSubmissionId: dispatch?.dispatchSubmissionId || item.dispatchSubmissionId, sentAt: dispatch?.sentAt || sentAt } : item;
    });
    return value;
  };
  completeQueueItem = (item: ThreadSnapshot['queueItems'][number]) => {
    const { threadId, submissionId, dispatchSubmissionId } = item;
    if (!dispatchSubmissionId) return;
    this.linkQueuedMessage(threadId, submissionId, dispatchSubmissionId);
    this.rememberAccepted(threadId, submissionId);
    this.rememberAccepted(threadId, dispatchSubmissionId);
    this.addMessage(threadId, queuedTranscriptMessage(item, dispatchSubmissionId));
  };
  acceptQueuedMessage = (id: string, submissionId: string) => {
    const item = this.get(id).queueItems.find(item => item.submissionId === submissionId || item.dispatchSubmissionId === submissionId);
    this.rememberAccepted(id, submissionId);
    if (item) this.rememberAccepted(id, item.submissionId);
    return item;
  };
  update = (id: string, patch: Patch | ((current: ThreadSnapshot) => Patch), remote = false, deferContext = false) => {
    if (!id) return;
    const snapshot = remote || typeof patch === 'function' ? this.get(id) : undefined;
    let next = typeof patch === 'function' ? patch(snapshot!) : patch;
    const execution = snapshot?.executionStatus;
    if (remote && next.executionStatus?.active && execution && terminalExecution(execution)
      && (next.executionStatus.turnId === execution.turnId
        || (next.executionStatus.eventEpoch && next.executionStatus.eventEpoch === execution.eventEpoch))
      && !newerExecution(next.executionStatus, execution)) {
      const { executionStatus: _stale, ...rest } = next;
      next = rest;
      if (!Object.keys(next).length) return;
    }
    this.rememberQueue(id, next.queueItems || []);
    const visible = next.queueItems ? undefined : snapshot;
    const current = remote ? visible ?? this.get(id) : this.committed.get(id) ?? this.empty(id);
    const keys = Object.keys(next) as (keyof Patch)[];
    if ((remote || keys.every(key => key === 'contextStatus'))
      && keys.every(key => signature(current[key]) === signature(next[key]))) {
      // Retain event ordering even when only its timestamp advanced, without notifying or persisting.
      if (next.contextStatus?.updatedAt && Date.parse(next.contextStatus.updatedAt) > (Date.parse(current.contextStatus.updatedAt || '') || 0)) {
        const target = remote ? this.live.get(id) : this.committed.get(id);
        if (target?.contextStatus) target.contextStatus = { ...target.contextStatus, updatedAt: next.contextStatus.updatedAt };
      }
      if (next.executionStatus && newerExecution(next.executionStatus, current.executionStatus)) {
        const target = this.live.get(id) || this.committed.get(id);
        if (target) target.executionStatus = { ...current.executionStatus, ...next.executionStatus };
      }
      return;
    }
    const notify = () => {
      const pending = this.contextNotifications.get(id);
      if (deferContext) {
        // Fixed window: continued usage events never postpone the trailing notification.
        if (!pending) this.contextNotifications.set(id, setTimeout(() => {
          this.contextNotifications.delete(id);
          this.notify();
        }, 180));
      } else {
        this.cancelContextNotification(id);
        this.notify();
      }
    };
    this.revisions.set(id, (this.revisions.get(id) || 0) + 1);
    this.fieldRevisions.set(id, { ...this.fieldRevisions.get(id),
      ...Object.fromEntries(keys.map(key => [key, this.revisions.get(id)])) });
    if (remote) {
      this.live.set(id, { ...this.live.get(id), ...next });
    } else {
      this.committed.set(id, { ...current, ...next });
      if (next.session) this.bodyRevisions.set(id, this.revisions.get(id)!);
      ++this.persistVersion;
      const live = this.live.get(id);
      if (live) for (const key of keys) delete live[key];
    }
    notify();
  };
  invalidate = (id: string, notify = true) => {
    this.revisions.set(id, (this.revisions.get(id) || 0) + 1);
    this.bodyRevisions.set(id, this.revisions.get(id)!);
    this.dirty.add(id);
    if (notify) this.notify();
  };
  request = (id: string) => {
    const promise = new Promise<boolean>(resolve => this.waiters.set(id, [...(this.waiters.get(id) || []), resolve]));
    this.invalidate(id);
    return promise;
  };
  finish = (id: string, error = '', status?: number) => {
    if (status) this.readErrorStatus.set(id, status); else this.readErrorStatus.delete(id);
    if (error) this.errors.set(id, error); else this.errors.delete(id);
    for (const resolve of this.waiters.get(id) || []) resolve(!error);
    this.waiters.delete(id);
  };
  restoreHistory = (id: string, history: SessionDetail, partial: boolean, revision: number, view?: ConversationPresentation) => {
    if (history.threadId !== id || historyReadIsStale(this.bodyRevisions.get(id) || 0, revision)) return;
    const current = this.committed.get(id) || this.empty(id);
    const body = current.session;
    const matches = Boolean(history.sourceRevision && body?.sourceRevision === history.sourceRevision);
    if (body && (partial || !matches
      || (body.contentVersion && history.contentVersion && historyReadIsStale(body.contentVersion, history.contentVersion)))) return;
    const messages = history.messages.filter(message => !isOptimisticId(message.id));
    if (!body && !this.synced.has(id)) {
      const pending = history.messages.filter(message => isOptimisticId(message.id)
        && !this.acceptedSubmissions.has(JSON.stringify([id, message.submissionId])));
      const local = this.localPending.get(id) || [];
      if (pending.length) this.localPending.set(id, mergeMessageList(pending, local));
    }
    const merged = body ? refreshSession({ ...history, messages }, body) : { ...history, messages };
    const expands = body && merged.messages.length > body.messages.length;
    if (body && !expands && !this.previewOnly.has(id)) return;
    if (matches && !partial) this.previewOnly.delete(id);
    if (!body && partial) this.previewOnly.add(id);
    const session = expands || (body && matches) ? { ...merged, hasMore: history.hasMore,
      nextBefore: history.nextBefore, nextCursor: history.nextCursor } : merged;
    const focus = current.focus ?? view?.focus;
    this.committed.set(id, { ...(!this.committed.has(id) && view ? view : current), focus, session });
    ++this.persistVersion;
    this.notify();
  };
  read = (id: string, sourceRevision: string, signal: AbortSignal, conversationId?: string, limit?: number) => {
    const pending = this.reads.get(id);
    if (pending && !pending.signal.aborted && (pending.limit ?? 0) >= (limit ?? 0)) return pending.promise;
    const revision = this.revisions.get(id) || 0;
    const restoreDeliveries = ({ deliveryMessages = [], session }: ConversationRead) => {
      let changed = false;
      for (const delivery of deliveryMessages) {
        if (this.acceptedSubmissions.has(JSON.stringify([id, delivery.submissionId]))
          || session?.messages.some(message => !isOptimisticId(message.id) && message.submissionId === delivery.submissionId)) continue;
        const current = this.localPending.get(id) || [];
        const matching = current.find(message => message.submissionId === delivery.submissionId);
        if (matching && (matching.deliveryState !== "pending" || delivery.state === "pending")) continue;
        const message: SessionMessage = {
          ...createOptimisticMessage(delivery.text, delivery.attachments, delivery.submissionId, delivery.createdAt),
          id: delivery.id, serverTimestamp:true, deliveryState: delivery.state, deliveryError: delivery.error,
          sendModelSettings: delivery.modelSettings,
        };
        this.localPending.set(id, mergeMessageList(current, message));
        ++this.persistVersion;
        changed = true;
      }
      return changed;
    };
    const snapshot = (result: ConversationRead): ThreadSnapshot => {
      const previous = this.get(id);
      const current = this.committed.get(id)?.session;
      if (historyReadIsStale(this.bodyRevisions.get(id) || 0, revision)) return previous;
      const incoming = result.session;
      const bodyReady = Object.hasOwn(result, 'session');
      const stale = current?.contentVersion && incoming?.contentVersion && historyReadIsStale(current.contentVersion, incoming.contentVersion);
      const session = stale ? current : incoming || current || null;
      const context = result.context || previous.contextStatus;
      const selectedSettings = this.committed.get(id)?.contextStatus.selectedSettings;
      const saved = selectedSettings || context.lastSuccessfulSettings;
      const model = saved ? saved.model : context.model;
      const contextStatus = saved ? { ...context, model, selectedSettings,
        reasoningEffort: saved.reasoningEffort } : context;
      return { session: session && { ...session, ...(incoming && result.historyFormatVersion ? { historyFormatVersion: result.historyFormatVersion } : {}), sourceRevision: bodyReady && !stale ? result.sourceRevision || session.sourceRevision : session.sourceRevision },
        contextStatus: { ...contextStatus, ...(result.context && bodyReady ? { usageSourceRevision: result.sourceRevision || session?.sourceRevision || '' } : {}) },
        focus: result.focus?.threadId === id ? result.focus : previous.focus,
        executionStatus: result.status, goal: 'goal' in result ? result.goal! : previous.goal,
        queueItems: result.queue, userInputRequest: 'input' in result ? result.input! : previous.userInputRequest };
    };
    const promise = conversationApi.snapshot(id, sourceRevision, signal, conversationId, limit).then(async result => {
      // A burst can displace the entire preview. Bridge back to the open history
      // before replacing its tail, using the server's actual page boundaries.
      const current = this.committed.get(id)?.session;
      if (current?.messages.length && !this.previewOnly.has(id) && result.session?.hasMore) {
        const known = new Set(current.messages.map(message => message.id));
        let tail = result.session;
        while (tail.hasMore && tail.messages.length && !known.has(tail.messages[0].id)
          && tail.messages.length < current.messages.length + PAGE_SIZE && !signal.aborted) {
          const older = await conversationApi.older(id, tail, signal, conversationId);
          const messages = mergeMessageList(older.messages, tail.messages);
          if (messages.length === tail.messages.length) break;
          tail = { ...tail, messages, hasMore: older.hasMore, nextCursor: older.nextCursor, nextBefore: older.nextBefore };
        }
        result = { ...result, session: tail };
      }
      if (result.detailErrors) console.error('[negus:conversation-details]', { threadId: id, errors: result.detailErrors });
      if (!signal.aborted) restoreDeliveries(result);
      const value = snapshot(result);
      if (result.session) this.readBodies.set(value, { ...result.session, sourceRevision: result.sourceRevision || result.session.sourceRevision });
      if (result.refreshBody) this.invalidate(id);
      return value;
    });
    const entry = { signal, promise, limit };
    this.reads.set(id, entry);
    void promise.finally(() => { if (this.reads.get(id) === entry) this.reads.delete(id); }).catch(() => {});
    return promise;
  };
  commit = (id: string, snapshot: ThreadSnapshot, revision: number, limit?: number) => {
    const incoming = this.readBodies.get(snapshot);
    const wasPreview = this.previewOnly.has(id);
    const previousCommitted = this.committed.get(id);
    const previousPending = this.localPending.get(id);
    const previousLive = signature(this.live.get(id), true);
    const hadError = this.errors.has(id);
    const wasDirty = this.dirty.has(id);
    const wasSynced = this.synced.has(id);
    this.rememberQueue(id, snapshot.queueItems, true);
    for (const message of snapshot.session?.messages || []) if (message.role === 'user' && message.submissionId && !isOptimisticId(message.id)) this.rememberAccepted(id, message.submissionId);
    snapshot = { ...snapshot, queueItems: this.visibleQueue(id, snapshot.queueItems) };
    if (snapshot.goal?.status === 'complete' && this.dismissedGoals.get(id) === goalCompletionKey(snapshot.goal)) snapshot = { ...snapshot, goal: null };
    const latest = this.committed.get(id);
    const focus = latest?.focus;
    if (focus && focus.revision >= (snapshot.focus?.revision ?? -1)) snapshot = { ...snapshot, focus };
    const live = this.live.get(id);
    const liveExecution = live?.executionStatus;
    const staleBody = historyReadIsStale(this.bodyRevisions.get(id) || 0, revision);
    const executionChangedDuringRead = (this.fieldRevisions.get(id)?.executionStatus || 0) > revision;
    // The send receipt's local clock must not outrank the first timed server state for this turn.
    const confirmsReceipt = liveExecution?.active && liveExecution.phase === 'working' && !liveExecution.startedAt
      && liveExecution.turnId && liveExecution.turnId === snapshot.executionStatus.turnId
      && (terminalExecution(snapshot.executionStatus) || (snapshot.executionStatus.active && snapshot.executionStatus.startedAt));
    const keepExecution = liveExecution && !confirmsReceipt && (terminalExecution(snapshot.executionStatus) || snapshot.executionStatus.active || executionChangedDuringRead)
      && (newerExecution(liveExecution, snapshot.executionStatus)
      || (executionChangedDuringRead
        && snapshot.executionStatus.turnId && liveExecution.turnId !== snapshot.executionStatus.turnId
        && executionOrder(liveExecution, snapshot.executionStatus) === null));
    for (const [key, changedAt] of Object.entries(this.fieldRevisions.get(id) || {}) as [keyof ThreadSnapshot, number][]) {
      if (changedAt <= revision) continue;
      if (key === 'focus') continue; // Compared by its own revision above.
      if (key === 'executionStatus') {
        if (!liveExecution && latest && terminalExecution(latest.executionStatus)
          && !newerExecution(snapshot.executionStatus, latest.executionStatus)) snapshot = { ...snapshot, executionStatus: latest.executionStatus };
        continue;
      }
      const context = key === 'contextStatus' ? live?.contextStatus : undefined;
      if (context) snapshot = { ...snapshot, contextStatus: { ...context,
        usageSourceRevision: context.model === snapshot.contextStatus.model
          && !staleBody
          ? snapshot.contextStatus.usageSourceRevision : undefined,
        model: snapshot.contextStatus.model, reasoningEffort: snapshot.contextStatus.reasoningEffort,
        selectedSettings: snapshot.contextStatus.selectedSettings,
        lastSuccessfulSettings: snapshot.contextStatus.lastSuccessfulSettings ?? context.lastSuccessfulSettings } };
      else {
        if (live && key in live) snapshot = { ...snapshot, [key]: live[key] };
        else if (latest) snapshot = { ...snapshot, [key]: latest[key] };
      }
    }
    if (keepExecution) snapshot = { ...snapshot, executionStatus: liveExecution };
    const current = latest?.session;
    if (current && (staleBody || (current.contentVersion && snapshot.session?.contentVersion
      && historyReadIsStale(current.contentVersion, snapshot.session.contentVersion)))) snapshot = { ...snapshot, session: current };
    else if (current && snapshot.session && !wasPreview) snapshot = { ...snapshot, session: refreshSession(current, snapshot.session) };
    if (snapshot.contextStatus.usageSourceRevision !== (snapshot.session?.sourceRevision || '')
      || staleBody) snapshot = { ...snapshot,
      contextStatus: { ...snapshot.contextStatus, usageSourceRevision: undefined } };
    const pending = this.localPending.get(id);
    if (pending && snapshot.session) {
      const ids = new Set(snapshot.session.messages.map(message => message.id));
      const merged = mergePendingOptimisticMessages(snapshot.session, pending);
      snapshot = { ...snapshot, session: { ...merged, messages: merged.messages.filter(message => ids.has(message.id)) } };
      const remaining = merged.messages.filter(message => isOptimisticId(message.id));
      if (remaining.length) this.localPending.set(id, remaining); else this.localPending.delete(id);
    }
    if (!staleBody && incoming && limit && snapshot.session?.sourceRevision === incoming.sourceRevision
      && !(current?.contentVersion && incoming.contentVersion && historyReadIsStale(current.contentVersion, incoming.contentVersion))) {
      if (limit > PREVIEW_SIZE || !incoming.hasMore || snapshot.session!.messages.length > limit) this.previewOnly.delete(id);
      else this.previewOnly.add(id);
    }
    if (incoming && !staleBody && snapshot.session?.sourceRevision === incoming.sourceRevision && this.completedMessages.has(id)) {
      const persisted = new Set(incoming.messages.map(message => message.id));
      const remaining = this.completedMessages.get(id)!.filter(message => !persisted.has(message.id));
      if (remaining.length) this.completedMessages.set(id, remaining);
      else this.completedMessages.delete(id);
    }
    this.committed.set(id, snapshot);
    if (live?.contextStatus) live.contextStatus = { ...live.contextStatus,
      usageSourceRevision: snapshot.contextStatus.usageSourceRevision,
      model: snapshot.contextStatus.model, reasoningEffort: snapshot.contextStatus.reasoningEffort,
      lastSuccessfulSettings: snapshot.contextStatus.lastSuccessfulSettings };
    this.synced.add(id);
    if (live?.executionStatus && !keepExecution) {
      const status = withStreamingStatus(snapshot.executionStatus, live.executionStatus);
      if (status !== snapshot.executionStatus) live.executionStatus = status;
      else delete live.executionStatus;
    }
    if (live && !staleBody) {
      for (const key of Object.keys(live) as (keyof Patch)[]) {
        if (key !== 'executionStatus' && (this.fieldRevisions.get(id)?.[key] || 0) <= revision) delete live[key];
      }
    }
    if (live && !Object.keys(live).length) this.live.delete(id);
    if (!staleBody) {
      this.dirty.delete(id);
      this.finish(id);
    }
    const dataChanged = signature(previousCommitted, true) !== signature(this.committed.get(id), true)
      || signature(previousPending, true) !== signature(this.localPending.get(id), true);
    if (!dataChanged && previousCommitted) {
      previousCommitted.executionStatus = snapshot.executionStatus;
      this.committed.set(id, previousCommitted);
    }
    const stateChanged = wasPreview !== this.previewOnly.has(id) || hadError !== this.errors.has(id) || wasDirty !== this.dirty.has(id)
      || wasSynced !== this.synced.has(id) || previousLive !== signature(this.live.get(id), true);
    if (dataChanged || wasPreview !== this.previewOnly.has(id)) ++this.persistVersion;
    return dataChanged || stateChanged;
  };
  addMessage = (id: string, message: SessionMessage) => {
    const matches = (item: SessionMessage) => item.id === message.id || sameSubmission(item, message);
    if (this.committed.get(id)?.session?.messages.some(matches) || this.localPending.get(id)?.some(matches)) return;
    if (!this.committed.has(id)) this.committed.set(id, this.empty(id));
    this.localPending.set(id, mergeMessageList(this.localPending.get(id) || [], message));
    if (isOptimisticId(message.id) && (message.deliveryState === 'failed' || message.deliveryState === 'occupied' || message.deliveryState === 'pending')) ++this.persistVersion;
    this.notify();
  };
  changeMessages = (id: string, update: (messages: SessionMessage[]) => SessionMessage[]) => {
    const current = this.localPending.get(id) || [], before = persistedPending(current), next = update(current);
    if (current.length === next.length && current.every((message, index) => message === next[index])) return;
    if (before !== persistedPending(next)) ++this.persistVersion;
    if (next.length) this.localPending.set(id, next); else this.localPending.delete(id);
    this.notify();
  };
  setArchived = (id: string, archived: boolean) => {
    this.finish(id);
    const session = this.committed.get(id)?.session;
    if (session) this.update(id, { session: { ...session, archived } }); else this.notify();
  };
  migrate = (from: string, to: string, detail: SessionDetail) => {
    const previous = this.get(from, false), existing = this.get(to, false);
    this.committed.set(to, { ...previous, ...existing, session: detail,
      queueItems: [...new Map([...previous.queueItems, ...existing.queueItems].map(item => [item.id, { ...item, threadId: to }])).values()],
      executionStatus: { ...previous.executionStatus, threadId: to }, contextStatus: { ...previous.contextStatus, threadId: to } });
    this.localPending.set(to, mergeMessageList(this.localPending.get(to) || [], this.localPending.get(from) || []));
    const choice = this.modelChoices.get(from);
    if (choice) this.modelChoices.set(to, choice);
    this.committed.delete(from); this.live.delete(from); this.localPending.delete(from); this.modelChoices.delete(from);
    this.dirty.delete(from); this.revisions.delete(from); this.errors.delete(from); this.synced.delete(from);
    this.fieldRevisions.delete(from); this.bodyRevisions.delete(from);
    this.cancelContextNotification(from);
    ++this.persistVersion;
    this.notify();
  };
}
