import { deviceKey } from '../../../shared/device';
import { cacheContent } from '../../../shared/state/cacheContent';
import { latestMessagePreview } from '../../../../../windows/server/conversations/content-preview.mjs';
import { visibleTaskPreview } from '../model/taskNotice';
import type { DirectoryProject } from "../../project-directory/model/types";
import type { Pins } from "../../project-directory/data/conversationPins";
import type { GroupRoom, GroupSnapshot } from "../../group-chat/model/types";
import { cleanStoredUserAttachments } from "../../../../../windows/server/conversations/user-attachment-envelope.mjs";
import { isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
import type { ConversationPresentation, SessionDetail, SessionSummary } from "../model/types";
import { readStorage, writeStorage } from "../../../shared/state/storage";

const storageKey = "negus-message-list-v1";
const legacyListKey = "negus-conversation-snapshot-v1";
const legacyStorageKey = "codex-collab-conversation-snapshot-v1";
export interface CachedConversation {
  savedAt: string;
  isPartial?: boolean;
  anchored?: boolean;
  session: SessionDetail;
}

export interface ConversationSnapshot {
  version: 1;
  projects?: DirectoryProject[];
  pins?: Pins;
  rooms?: GroupRoom[];
  savedAt: string;
  isPartial?: boolean;
  selectedId: string;
  sessions: SessionSummary[];
  session: SessionDetail | null;
  recentSessions?: CachedConversation[];
  presentation?: Record<string, ConversationPresentation>;
}

const isSessionDetail = (value: unknown): value is SessionDetail => Boolean(
  value
  && typeof value === "object"
  && typeof (value as SessionDetail).threadId === "string"
  && Array.isArray((value as SessionDetail).messages),
);

const cleanRecord = (threadId: string, entry: CachedConversation, view?: ConversationPresentation) => {
  const { session } = entry;
  if (!isSessionDetail(session) || session.threadId !== threadId) return;
  // Cached model-input bubbles have no native item identity. Reread the old body once.
  const format = session.historyFormatVersion;
  const legacy = (format != null && format < 5) || ((format ?? 0) < 6
    && session.messages.some(message => message.id.startsWith('goal:')));
  const messages = session.messages.map(cleanStoredUserAttachments).filter(message => !message.id.startsWith("stream-")
    && (!isOptimisticId(message.id) || message.deliveryState === "failed" || message.deliveryState === "occupied" || message.deliveryState === "pending"));
  // Keep local drafts and failed sends when retiring a pre-merge history page.
  const sanitized = legacy || messages.length !== session.messages.length || messages.some(message => isOptimisticId(message.id));
  return {
    session: { ...session, messages: legacy ? messages.filter(message => isOptimisticId(message.id)) : messages,
      ...(sanitized && { sourceSignature: undefined, sourceRevision: undefined }) },
    isPartial: Boolean(entry.isPartial || sanitized),
    view: view && {
      ...view,
      contextStatus: ['completed', 'failed'].includes(view.contextStatus.phase)
        ? { ...view.contextStatus, phase: "idle" as const, message: "", compactionUpdatedAt: null } : view.contextStatus,
      ...(sanitized && { syncSignature: undefined }), streamingText: "", commentaryText: "",
      executionStatus: { ...view.executionStatus, streamingText: "", streamingItemId: "", commentary: "" },
    },
  };
};

const asList = (value: ConversationSnapshot | null | undefined) => value?.version === 1 && Array.isArray(value.sessions)
  ? { version: 1 as const, savedAt: value.savedAt, selectedId: value.selectedId, sessions: value.sessions,
    projects: value.projects, pins: value.pins, rooms: value.rooms, session: null }
  : null;

let restored: ConversationSnapshot | null = null;
let database: Promise<IDBDatabase> | undefined;
let writes = Promise.resolve(true);
export const flushConversationSnapshot = () => writes;

export const openConversationCache = () => database ||= new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(deviceKey('negus-conversations'), 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('threads', { keyPath: 'threadId' });
    request.result.createObjectStore('metadata');
  };
  request.onsuccess = () => {
    request.result.onversionchange = () => { request.result.close(); database = undefined; };
    resolve(request.result);
  };
  request.onerror = () => { database = undefined; reject(request.error); };
  request.onblocked = () => { database = undefined; reject(new Error('Conversation cache upgrade blocked')); };
});
export const readConversationSnapshot = () => restored;
export const PREVIEW_SIZE = 5;
export const PAGE_SIZE = 20;
type RecordEntry = { threadId: string; entry: CachedConversation; view?: ConversationPresentation };
export const groupPreviews = new Map<string, GroupSnapshot>();
const savedRecords = new Map<string, RecordEntry>();

// A small row per conversation loads with the directory. Full histories stay on disk.
export async function readCachedRecord<T>(key: IDBValidKey, table = "metadata") {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openConversationCache();
    return await new Promise<T | undefined>((resolve, reject) => {
      const request = db.transaction(table).objectStore(table).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch (error) { console.error("[negus:cache]", error); }
}

export async function readHistoryCache(threadId: string, preview = false) {
  const record = await readCachedRecord<RecordEntry>(preview ? ['first', threadId] : threadId,
    preview ? 'metadata' : 'threads');
  const clean = record?.entry && cleanRecord(threadId, record.entry, record.view);
  if (clean) {
    const { session } = clean;
    // Older preview rows counted receipts toward five and copied the full-history cursor.
    const incomplete = preview && session.hasMore && session.messages.filter(message => !isOptimisticId(message.id)).length < PREVIEW_SIZE;
    const legacyCut = preview && session.hasMore && !record?.entry.anchored;
    const head = legacyCut ? { ...session, nextBefore: session.nextBefore ?? 0, nextCursor: null } : session;
    return { session: incomplete ? { ...head, sourceRevision: undefined } : head, partial: clean.isPartial, view: clean.view };
  }
}

export async function restoreConversationCache() {
  const local = asList(readStorage<ConversationSnapshot>(storageKey));
  if (local) return restored = local;
  const legacy = await readCachedRecord<ConversationSnapshot>('snapshot');
  restored = asList(legacy) || asList(readStorage<ConversationSnapshot>(legacyListKey))
    || asList(readStorage<ConversationSnapshot>(legacyStorageKey));
  // An empty list also records that the old metadata was checked.
  writeStorage(storageKey, restored || { version: 1, savedAt: '', selectedId: '', sessions: [], session: null });
  return restored;
}

export function mergeListRow(next: SessionSummary, old?: SessionSummary, cached?: SessionDetail): SessionSummary {
  const summary = old && !next.title?.trim() ? { ...next, title: old.title } : next;
  if (cached) {
    const preview = latestMessagePreview(cached.messages.slice(-PREVIEW_SIZE));
    // Activity clocks can advance during recovery. Only compare message clocks for preview ownership.
    const version = summary.sourceRevision;
    const current = version && (cached.sourceRevision === version || cached.sourceRevision?.startsWith(version + '|'));
    const listedAt = summary.latestMessageAt || (summary.latestMessage ? summary.updatedAt : undefined);
    const listedTime = Date.parse(listedAt || '') || 0;
    const bodyTime = Date.parse(preview?.latestMessageAt || '') || 0;
    const pending = !current && summary !== cached && (version ? listedTime >= bodyTime
      : listedTime > bodyTime && (summary.latestMessage || summary.cachedPreview !== cached.cachedPreview));
    const text = pending && visibleTaskPreview(summary.latestMessage);
    const listed = text ? (text.startsWith('助手：') ? { role: 'assistant' as const, text: text.slice(3) } : text)
      : pending && summary.cachedPreview;
    return { ...summary, cwd: summary.cwd ?? cached.cwd, createdBy: summary.createdBy ?? cached.createdBy,
      creatorName: summary.creatorName ?? cached.creatorName,
      latestMessage: undefined, latestMessageAt: pending && listedAt ? listedAt : preview?.latestMessageAt,
      cachedPreview: listed || preview?.cachedPreview };
  }
  if (!old) return summary;
  const oldTime = old.latestMessageAt || old.updatedAt;
  const nextTime = next.latestMessageAt || next.updatedAt;
  const older = Date.parse(oldTime) > (Date.parse(nextTime) || 0);
  const hasPreview = typeof next.cachedPreview === 'string' ? next.cachedPreview.trim() : next.cachedPreview?.text?.trim();
  return { ...summary,
    updatedAt: Number.isFinite(Date.parse(next.updatedAt)) ? next.updatedAt : old.updatedAt,
    latestMessageAt: older ? oldTime : next.latestMessageAt || old.latestMessageAt,
    latestMessage: next.latestMessage || old.latestMessage,
    cachedPreview: hasPreview && !(older && old.cachedPreview) ? next.cachedPreview : old.cachedPreview };
}

type SnapshotInput = Pick<ConversationSnapshot, 'selectedId' | 'sessions' | 'projects' | 'pins' | 'rooms'> & {
  saveList?: boolean;
  session?: SessionDetail | null;
  cachedSessions?: ReadonlyMap<string, SessionDetail>;
  presentation?: Record<string, ConversationPresentation>;
  partial?: ReadonlySet<string>;
};

export function writeConversationSnapshot({ saveList = true, session, cachedSessions = new Map(), presentation = {}, partial, ...directory }: SnapshotInput) {
  const savedAt = new Date().toISOString();
  if (saveList) {
    restored = { ...directory, version: 1, savedAt, session: null };
    writeStorage(storageKey, restored);
  }
  const changes: RecordEntry[] = [];
  const entries = session && !cachedSessions.has(session.threadId)
    ? new Map(cachedSessions).set(session.threadId, session) : cachedSessions;
  for (const [threadId, session] of entries) {
    if (threadId.startsWith('pending:')) continue;
    const previous = savedRecords.get(threadId);
    const view = presentation[threadId];
    const isPartial = partial?.has(threadId) ?? false;
    if (previous?.entry.session === session && previous.entry.isPartial === isPartial
      && previous.view?.executionStatus === view?.executionStatus && previous.view?.contextStatus === view?.contextStatus
      && previous.view?.focus === view?.focus && previous.view?.goal === view?.goal && previous.view?.queueItems === view?.queueItems
      && previous.view?.userInputRequest === view?.userInputRequest) continue;
    const record = { threadId, entry: { savedAt, session, isPartial }, view };
    savedRecords.set(threadId, record);
    changes.push(record);
  }
  if (typeof indexedDB === 'undefined' || !changes.length) return writes;
  writes = writes.then(async () => {
    const db = await openConversationCache();
    const rows = changes.map(({ entry, threadId, view }) => {
      const clean = cleanRecord(threadId, entry, view);
      if (!clean) return;
      const session = clean.session;
      const formal = session.messages.filter(message => !isOptimisticId(message.id));
      const omitted = formal.length - PREVIEW_SIZE;
      const short = omitted > 0;
      // A cursor for the full history points past the omitted messages. Resume at the first retained ID.
      const start = short ? session.messages.indexOf(formal[omitted]) : 0;
      const first = short ? { ...session, messages: session.messages.filter((message, index) =>
        index >= start || isOptimisticId(message.id)), hasMore: true,
        nextBefore: (session.nextBefore ?? 0) + omitted, nextCursor: null } : session;
      const head = { threadId, entry: { session: first, anchored: true, savedAt, isPartial: short || clean.isPartial },
        view: clean.view && { ...clean.view, focus: cacheContent(clean.view.focus) } };
      return { head, full: entry.isPartial ? undefined : { threadId, entry: { ...entry, session }, view: head.view } };
    });
    const commit = (includeHistory: boolean) => new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['threads', 'metadata'], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const metadata = tx.objectStore('metadata');
      for (const row of rows) {
        if (!row) continue;
        metadata.put(row.head, ['first', row.head.threadId]);
        if (includeHistory && row.full) tx.objectStore('threads').put(row.full);
      }
    });
    try { await commit(true); }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
      // Evict one old history at a time, retaining its five-message preview.
      const oldest = [...directory.sessions].reverse().find(row =>
        row.threadId !== directory.selectedId && !directory.pins?.times[row.threadId] && !row.archived);
      if (oldest) db.transaction("threads", "readwrite").objectStore("threads").delete(oldest.threadId);
      await commit(false);
    }
    return true;
  }).catch(error => {
    savedRecords.clear();
    console.error('[negus:conversation-cache]', error);
    return false;
  });
  return writes;
}
