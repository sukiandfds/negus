import type { DirectoryProject } from "../../project-directory/model/types";
import type { Pins } from "../../project-directory/data/conversationPins";
import type { GroupRoom, GroupSnapshot } from "../../group-chat/model/types";
import { cleanStoredUserAttachments } from "../../../../../windows/server/conversations/user-attachment-envelope.mjs";
import { isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
import type { ConversationPresentation, SessionDetail, SessionSummary } from "../model/types";
import { readStorage, writeStorage } from "../../../shared/state/storage";

const storageKey = "negus-conversation-snapshot-v1";
const legacyStorageKey = "codex-collab-conversation-snapshot-v1";
export interface CachedConversation {
  savedAt: string;
  isPartial?: boolean;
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

const validSnapshot = (value: ConversationSnapshot | null): ConversationSnapshot | null => {
  if (!value || value.version !== 1 || !Array.isArray(value.sessions)) return null;
  if (value.session && !isSessionDetail(value.session)) return null;
  if (value.session && value.session.threadId !== value.selectedId) return null;
  const recentSessions = Array.isArray(value.recentSessions)
    ? value.recentSessions.filter((entry) => Boolean(
      entry
      && typeof entry.savedAt === "string"
      && isSessionDetail(entry.session)
      && entry.session.threadId !== value.selectedId,
    ))
    : [];
  // Cached model-input bubbles have no native item identity. Reread the old body once.
  const needsHistoryReread = (session: SessionDetail) => session.historyFormatVersion !== undefined && session.historyFormatVersion < 5;
  const sanitized = new Set<string>();
  const cleanSession = (session: SessionDetail) => {
    const messages = session.messages.map(cleanStoredUserAttachments).filter(message => !message.id.startsWith("stream-")
      && (!isOptimisticId(message.id) || message.deliveryState === "failed" || message.deliveryState === "occupied" || message.deliveryState === "pending"));
    if (messages.length === session.messages.length && !messages.some(message => isOptimisticId(message.id))) return messages.some((m, i) => m !== session.messages[i]) ? { ...session, messages } : session;
    sanitized.add(session.threadId);
    return { ...session, messages, sourceSignature: undefined };
  };
  const session = value.session && !needsHistoryReread(value.session) ? cleanSession(value.session) : null;
  const recent = recentSessions.filter((entry) => !needsHistoryReread(entry.session)).map(entry => {
    const session = cleanSession(entry.session);
    return { ...entry, session, isPartial: Boolean(entry.isPartial || sanitized.has(session.threadId)) };
  });
  return {
    ...value,
    sessions: value.sessions.map(({ messages: _messages, ...summary }: SessionSummary & { messages?: unknown }) => summary),
    session,
    isPartial: Boolean(value.isPartial || (session && sanitized.has(session.threadId))),
    recentSessions: recent,
    presentation: value.presentation && Object.fromEntries(Object.entries(value.presentation).map(([id, view]) => [id, {
      ...view, ...(sanitized.has(id) ? { syncSignature: undefined } : {}), streamingText: "", commentaryText: "",
      executionStatus: { ...view.executionStatus, streamingText: "", streamingItemId: "", commentary: "" },
    }])),
  };
};

const readLegacySnapshot = () => [storageKey, legacyStorageKey]
  .map(key => validSnapshot(readStorage<ConversationSnapshot>(key)))
  .sort((a, b) => (Date.parse(b?.savedAt || "") || 0) - (Date.parse(a?.savedAt || "") || 0))[0] || null;

// FEAT-001: metadata and each conversation commit together; rewrite only changed records.
let restored: ConversationSnapshot | null = null;
let database: Promise<IDBDatabase> | undefined;
let writes = Promise.resolve(true);
export const flushConversationSnapshot = () => writes;

export const openConversationCache = () => database ||= new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('negus-conversations', 1);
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

export async function readHistoryCache(threadId: string) {
  const record = await readCachedRecord<RecordEntry>(threadId, "threads");
  const detail = record?.entry.session;
  if (detail?.threadId === threadId && (detail.historyFormatVersion ?? 0) >= 5) return detail;
}

export const restoreConversationCache = async () => {
  if (typeof indexedDB === 'undefined') return restored = readLegacySnapshot();
  try {
    const db = await openConversationCache();
    restored = await new Promise<ConversationSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(['threads', 'metadata']);
      const metadata = tx.objectStore('metadata');
      const header = metadata.get('snapshot');
      const groups = metadata.getAll(IDBKeyRange.bound(['group'], ['group', []]));
      const heads = metadata.getAll(IDBKeyRange.bound(['first'], ['first', []]));
      let legacy: IDBRequest | undefined;
      header.onsuccess = () => {
        if (header.result && !header.result.splitHistory) {
          const id = new URLSearchParams(location.search).get('thread') || header.result.selectedId;
          if (id) legacy = tx.objectStore('threads').get(id);
        }
      };
      tx.oncomplete = () => {
        for (const group of groups.result) groupPreviews.set(group.room.id, group);
        const value = header.result;
        if (!value) return resolve(null);
        const records: RecordEntry[] = heads.result;
        if (legacy?.result) records.push(legacy.result);
        const selectedId = new URLSearchParams(location.search).get('thread') || value.selectedId;
        const selected = records.find(row => row.threadId === selectedId);
        resolve(validSnapshot({ ...value, selectedId, session: selected?.entry.session || null,
          isPartial: selected?.entry.isPartial, recentSessions: records.map(row => row.entry),
          presentation: Object.fromEntries(records.filter(row => row.view).map(row => [row.threadId, row.view!])) }));
      };
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } catch (error) { console.error('[negus:conversation-cache]', error); }
  return restored ||= readLegacySnapshot();
};

type SnapshotInput = Pick<ConversationSnapshot, 'selectedId' | 'sessions' | 'projects' | 'pins' | 'rooms'> & {
  session?: SessionDetail | null;
  cachedSessions?: ReadonlyMap<string, SessionDetail>;
  presentation?: Record<string, ConversationPresentation>;
  partial?: ReadonlySet<string>;
};

export function writeConversationSnapshot({ session, cachedSessions = new Map(), presentation = {}, partial, ...directory }: SnapshotInput) {
  const savedAt = new Date().toISOString();
  const header = { ...directory, version: 1 as const, savedAt, splitHistory: true };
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
      && previous.view?.goal === view?.goal && previous.view?.queueItems === view?.queueItems
      && previous.view?.userInputRequest === view?.userInputRequest) continue;
    const record = { threadId, entry: { savedAt, session, isPartial }, view };
    savedRecords.set(threadId, record);
    changes.push(record);
  }
  if (typeof indexedDB === 'undefined') {
    restored = validSnapshot({ ...header, session: entries.get(header.selectedId) || null, presentation,
      recentSessions: [...savedRecords.values()].map(record => record.entry) });
    return writeStorage(storageKey, restored);
  }
  writes = writes.then(async () => {
    const db = await openConversationCache();
    const rows = changes.map(({ entry, threadId, view }) => {
      const clean = validSnapshot({ version: 1, savedAt, selectedId: threadId, sessions: [],
        session: entry.session, isPartial: entry.isPartial, presentation: view ? { [threadId]: view } : {} });
      if (!clean?.session) return;
      const session = clean.session;
      const short = session.messages.length > PREVIEW_SIZE;
      const first = short ? { ...session, messages: session.messages.slice(-PREVIEW_SIZE), hasMore: true } : session;
      const head = { threadId, entry: { session: first, savedAt, isPartial: short || clean.isPartial },
        view: clean.presentation?.[threadId] };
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
      metadata.put(header, 'snapshot');
    });
    try { await commit(true); }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
      // Evict one old history at a time, retaining its five-message preview.
      const oldest = [...directory.sessions].reverse().find(row =>
        row.threadId !== header.selectedId && !directory.pins?.times[row.threadId] && !row.archived);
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
