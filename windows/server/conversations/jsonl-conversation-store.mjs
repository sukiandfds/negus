import { createRolloutListIndex } from "./rollout-list-index.mjs";
import { matchesProjectRoot } from './project-path.mjs';
import { contentPreview } from "./content-preview.mjs";
import { shortConversationTitle } from './conversation-title.mjs';
import { createSessionState, processLine } from "./rollout-messages.mjs";
import { mergeIdentified } from "./message-identity.mjs";
import { latestRolloutFile, openRollout, orderedRolloutFiles } from './rollout-file.mjs';
import fs from "node:fs";
import { createHash } from "node:crypto";
import { readJsonFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";
import fsp from "node:fs/promises";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { messagePreview, previewText } from "./content-blocks.mjs";
import { conversationSourceRevision } from "./conversation-version-store.mjs";

const walkJsonl = async (directory) => {
  let entries = [];
  try { entries = await fsp.readdir(directory, { withFileTypes: true }); } catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const groups = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walkJsonl(fullPath);
    return entry.isFile() && /\.jsonl(?:\.zst)?$/.test(entry.name) ? [fullPath] : [];
  }));
  return groups.flat();
};

const threadIdFromFile = (file) => path.basename(file).match(/[0-9a-f]{8}-[0-9a-f-]{27,}/iu)?.[0] || path.basename(file);

export function paginateRolloutSession(session, { before, beforeMessageId, cursor, limit } = {}) {
  if (!limit) return session;
  const anchor = beforeMessageId ? session.messages.findIndex(message => message.id === beforeMessageId || message.itemId === beforeMessageId) : -1;
  if (beforeMessageId && anchor < 0) throw Object.assign(new Error("历史分页位置已变化，请刷新对话后重试"), { statusCode: 409 });
  if (cursor && !beforeMessageId) throw Object.assign(new Error("历史分页游标已变化，请刷新对话后重试"), { statusCode: 409 });
  const end = Math.min(anchor >= 0 ? anchor : Number.isSafeInteger(before) ? before : session.messages.length, session.messages.length);
  const start = Math.max(0, end - limit);
  return { ...session, messages: session.messages.slice(start, end), hasMore: start > 0, nextBefore: start || null };
}

const positionVersion = 1;
const digest = value => createHash("sha256").update(value).digest("hex");
const mergeMessages = messages => mergeIdentified(messages, (previous, latest) =>
  previous.submissionId && !latest.submissionId ? { ...latest, submissionId: previous.submissionId } : latest);

const canLocateMessages = header => !header.file.endsWith(".zst") && !header.copiedAt && !header.nativeSubagent;

// Replay a whole protocol turn: receipts can precede the message, IDs can be
// bound by the next event, and a later event can supersede or finish a reply.
function parseLocatedLine(state, line, registerMedia, start, end) {
  const location = state.location;
  const count = state.messages.length;
  processLine(state, line, registerMedia, item => {
    const { type, turn_id: turn } = item.payload || {};
    if (item.type === "compacted" || ["ContextCompaction", "thread_rolled_back"].includes(item.payload?.item?.type || type)) location.safe = false;
    if (item.type !== "event_msg") return;
    if (type === "task_started") {
      if (!turn || location.turns.has(turn) || state.pendingAssistantMedia.length) location.safe = false;
      location.turns.add(turn);
      location.window = { turn, start, end, ordinal: state.messageSequence };
    } else if (turn && turn !== location.window?.turn && ["item_completed", "user_message", "agent_message", "task_complete", "turn_aborted"].includes(type)) {
      location.safe = false;
    }
  });
  const window = location.window;
  if (window) window.end = end;
  if (state.messages.length > count) {
    const message = state.messages.at(-1);
    if (!window || message.turnId !== window.turn) location.safe = false;
    else location.windows.set(message, window);
  }
  location.complete = end;
}

export const createJsonlConversationStore = ({ sessionRoot, fallbackSessionRoots = [], projectRoot, projectRoots = [projectRoot], registerMedia, onChange, onHistoryError }) => {
  const historyRoots = [...new Set([sessionRoot, ...fallbackSessionRoots])];
  const archivedRoots = historyRoots.map(root => path.join(path.dirname(root), 'archived_sessions'));
  const headerCache = new Map();
  const projectHeaders = new Map();
  const sessionCache = new Map();
  const recentPreviews = new Map();
  const reading = new Map();
  let initializePromise;
  let reconcileTimer;

  const sameProject = cwd => matchesProjectRoot(projectRoots, cwd);

  const isArchivedFile = (file) => {
    const candidate = path.resolve(file).toLowerCase();
    return archivedRoots.some(directory => {
      const root = path.resolve(directory).toLowerCase();
      return candidate === root || candidate.startsWith(`${root}${path.sep}`);
    });
  };

  const readHeader = async (file, refresh = false, knownStat) => {
    if (!refresh && headerCache.has(file)) return headerCache.get(file);
    let handle;
    try {
      const revision = conversationSourceRevision(knownStat || await fsp.stat(file));
      if (headerCache.get(file)?.revision === revision) return headerCache.get(file);
      handle = await openRollout(file);
      const decoder = new StringDecoder("utf8");
      const buffer = Buffer.alloc(32768);
      let offset = 0;
      let carry = "";
      while (offset < 1024 * 1024) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
        if (!bytesRead) break;
        offset += bytesRead;
        const lines = (carry + decoder.write(buffer.subarray(0, bytesRead))).split(/\r?\n/u);
        carry = lines.pop() || "";
        for (const line of lines) {
          try {
            const item = JSON.parse(line);
            if (item?.type !== "session_meta") continue;
            const header = {
              file, revision,
              cwd: item.payload?.cwd || "",
              historyBase: item.payload?.history_base,
              historyMode: item.payload?.history_mode || "legacy",
              copiedAt: !item.payload?.history_mode && item.payload?.originator === "negus" ? item.timestamp : null,
              cliVersion: item.payload?.cli_version || "",
              threadId: item.payload?.id || item.payload?.session_id || threadIdFromFile(file),
              title: item.payload?.name || item.payload?.title || null,
              archived: isArchivedFile(file),
              forkedFromId: item.payload?.forked_from_id || null,
              nativeSubagent: Boolean(item.payload?.source?.subagent || item.payload?.source?.subAgent),
              parentThreadId: item.payload?.source?.subagent?.thread_spawn?.parent_thread_id
                || item.payload?.source?.subAgent?.thread_spawn?.parent_thread_id || null,
            };
            headerCache.set(file, header);
            return header;
          } catch {}
        }
      }
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    finally { await handle?.close().catch(() => {}); }
    return null;
  };

  const addFile = async (file) => {
    if (!/\.jsonl(?:\.zst)?$/.test(file)) return false;
    let header;
    try { header = await readHeader(file, true); }
    catch (error) { headerCache.set(file, { file, threadId: threadIdFromFile(file), error }); return false; }
    if (!header) headerCache.set(file, { file, threadId: threadIdFromFile(file), invalid: true });
    if (!header || !sameProject(header.cwd)) return false;
    projectHeaders.set(file, header);
    return true;
  };

  const reconcile = async () => {
    const files = (await Promise.all([...historyRoots, ...archivedRoots].map(walkJsonl))).flat();
    const existing = new Set(files);
    for (const file of projectHeaders.keys()) {
      if (!existing.has(file)) {
        projectHeaders.delete(file);
        headerCache.delete(file);
        sessionCache.delete(file);
        recentPreviews.delete(file);
      }
    }
    await Promise.all(files.filter((file) => !headerCache.has(file)).map(addFile));
  };

  const initialize = () => {
    initializePromise ||= reconcile();
    return initializePromise;
  };

  const withCurrentIndex = async (read) => {
    await initialize();
    try { return await read(); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      await reconcile();
      return read();
    }
  };

  const scheduleReconcile = () => {
    clearTimeout(reconcileTimer);
    reconcileTimer = setTimeout(() => void reconcile().then(() => onChange({ type: "sessions_changed" })), 500);
  };

  let watcher;
  try {
    watcher = fs.watch(sessionRoot, { recursive: true }, (event, filename) => {
      if (!filename || !/\.jsonl(?:\.zst)?$/.test(String(filename))) return;
      if (event === "rename") { scheduleReconcile(); return; }
      const file = path.resolve(sessionRoot, String(filename));
      const header = projectHeaders.get(file);
      if (header) {
        onChange({ type: "sessions_changed", threadId: header.threadId });
      } else {
        scheduleReconcile();
      }
    });
    watcher.on("error", scheduleReconcile);
  } catch {}

  const fallbackTimer = setInterval(() => void reconcile(), 60000);
  fallbackTimer.unref?.();

  const readAppend = async (file, start, length) => {
    if (length <= 0) return Buffer.alloc(0);
    const handle = await openRollout(file);
    try {
      const buffer = Buffer.alloc(length);
      let total = 0;
      while (total < length) {
        const { bytesRead } = await handle.read(buffer, total, length - total, start + total);
        if (!bytesRead) break;
        total += bytesRead;
      }
      return buffer.subarray(0, total);
    } finally { await handle.close(); }
  };

  const positionFile = file => path.join(projectRoot, "runtime", "conversation-index", `messages-${digest(file)}.json`);
  const verifyRevision = async (file, revision) => {
    if (conversationSourceRevision(await fsp.stat(file)) !== revision)
      throw Object.assign(new Error("对话更新中，请重试同步"), { statusCode: 409 });
  };
  const hasSamePrefix = async (file, size, expected) => {
    const hash = createHash("sha256");
    for (let offset = 0; offset < size;) {
      const chunk = await readAppend(file, offset, Math.min(size - offset, 1024 * 1024));
      if (!chunk.length) return false;
      hash.update(chunk);
      offset += chunk.length;
    }
    return hash.digest("hex") === expected;
  };
  const savePositions = async (header, state) => {
    const location = state.location;
    if (!location?.safe) return false;
    if (location.saved === state.revision) return true;
    const messages = mergeMessages(state.messages);
    // Global alias merges may need state from a different turn. Keep the old path.
    if (messages.length !== state.messages.length) return false;
    const rows = messages.map((message, sequence) => {
      const { turn, start, end, ordinal } = location.windows.get(message);
      return [message.id, turn, start, end, ordinal, sequence];
    });
    const data = [positionVersion, header.file, state.revision, location.complete, rows];
    await writeJsonFileAtomic(positionFile(header.file), [data, digest(JSON.stringify(data))], { mode: 0o600, space: 0 });
    location.saved = state.revision;
    return true;
  };
  const readPositions = async (header, stat, revision) => {
    try {
      const [data, checksum] = await readJsonFile(positionFile(header.file)) || [];
      if (!Array.isArray(data) || digest(JSON.stringify(data)) !== checksum) return null;
      const [format, file, version, complete, rows] = data;
      if (format === positionVersion && file === header.file && version === revision
          && Number.isSafeInteger(complete) && complete >= 0 && complete <= stat.size && Array.isArray(rows)) return rows;
    } catch (error) {
      if (!(error instanceof SyntaxError) && error.code !== "EACCES" && error.code !== "EPERM") throw error;
    }
    return null;
  };

  const readSessionData = async (header, request) => {
    const stat = await fsp.stat(header.file);
    let size = stat.size;
    if (header.file.endsWith(".zst")) { const handle = await openRollout(header.file); size = (await handle.stat()).size; await handle.close(); }
    if (request.endByte !== undefined) size = Math.min(size, request.endByte);
    let state = request.transient ? null : sessionCache.get(header.file) || recentPreviews.get(header.file);
    if (!request.transient) recentPreviews.delete(header.file);
    const revision = conversationSourceRevision(stat);
    const plain = !header.file.endsWith(".zst");
    const changed = state && state.revision !== revision;
    // A larger file can also be an edit followed by an append. Verify its old
    // bytes before retaining any earlier parser state or message positions.
    const append = changed && plain && state.inode === stat.ino && size > state.offset
      && await hasSamePrefix(header.file, state.offset, state.sourceHash.copy().digest("hex"));
    if (!state || (changed && !append)) {
      state = createSessionState(header);
      if (plain) state.sourceHash = createHash("sha256");
      if (request.endByte === undefined && canLocateMessages(header)) {
        state.location = { safe: true, turns: new Set(), windows: new WeakMap(), complete: 0 };
      }
    }
    state.inode = stat.ino;
    state.revision = revision;
    const appended = await readAppend(header.file, state.offset, size - state.offset);
    const appendStart = state.offset;
    state.offset += appended.length;
    state.sourceHash?.update(appended);
    if (appended.length) {
      const lines = (state.carry + state.decoder.write(appended)).split("\n");
      state.carry = lines.pop() || "";
      try {
        // Old Negus copies omitted the format flag. In the frozen prefix prefer the legacy
        // representation if it exists for this turn/role; otherwise keep its native items.
        if (header.copiedAt && !state.copiedLegacy) {
          state.copiedLegacy = new Set();
          let turn;
          for (const line of lines) {
            if (!line.includes('"task_started"') && !line.includes('"user_message"') && !line.includes('"agent_message"')) continue;
            const { type, timestamp, payload } = JSON.parse(line);
            if (type !== "event_msg" || timestamp >= header.copiedAt) continue;
            if (payload.type === "task_started") turn = payload.turn_id;
            if (["user_message", "agent_message"].includes(payload.type)) state.copiedLegacy.add((payload.turn_id || turn) + ":" + payload.type);
          }
        }
        let byteCursor = 0;
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index];
          if (state.location) {
            byteCursor = appended.indexOf(10, byteCursor) + 1;
            parseLocatedLine(state, line, registerMedia, state.location.complete, appendStart + byteCursor);
          } else processLine(state, line, registerMedia);
          if (index % 1024 === 1023) await new Promise(setImmediate);
        }
      }
      catch (error) { if (!request.transient) sessionCache.delete(header.file); throw error; }
    }
    if (plain) await verifyRevision(header.file, revision);
    const located = !request.summaryOnly && await savePositions(header, state).catch(() => false);
    if (!request.transient && request.summaryOnly && !sessionCache.has(header.file)) {
      // Keep the incremental parser for a few active files, never the entire catalog.
      recentPreviews.set(header.file, state);
      if (recentPreviews.size > 4) recentPreviews.delete(recentPreviews.keys().next().value);
    } else if (!request.transient) sessionCache.set(header.file, state);

    const latestUser = state.messages.findLast((item) => item.role === "user")?.text || "";
    const latestAssistant = state.messages.findLast((item) => item.role === "assistant")?.text || "";
    return {
      threadId: state.threadId,
      sourceRevision: revision,
      file: path.basename(header.file),
      source: state.cliVersion === "0.122.0" ? "happy" : "codex",
      title: header.title?.trim()
        || shortConversationTitle(state.messages.find((item) => item.role === "user" && item.text?.trim())?.text)
        || `新对话 · ${state.threadId.slice(-6)}`,
      updatedAt: state.messages.findLast((item) => (item.role === "user" || item.role === "assistant") && item.createdAt)?.createdAt || stat.mtime.toISOString(),
      messageCount: state.messages.length,
      latestUser: previewText(contentPreview({text: latestUser}), 260),
      latestAssistant: previewText(contentPreview({text: latestAssistant}), 260),
      latestMessage: messagePreview(state.messages.at(-1)),
      archived: Boolean(header.archived),
      cwd: header.cwd || null,
      forkedFromId: header.forkedFromId,
      nativeSubagent: header.nativeSubagent === true,
      parentThreadId: header.parentThreadId || null,
      messages: state.messages,
      ...(request.transient && { located }),
      ...(request.endByte !== undefined && { userMessageEvents: [...state.userMessageEvents.values()] }),
    };
  };

  const readSession = (header, summaryOnly = false) => {
    const key = header.file;
    let request = reading.get(key);
    if (!request) {
      request = { summaryOnly };
      request.promise = readSessionData(header, request).finally(() => reading.delete(key));
      reading.set(key, request);
    } else if (!summaryOnly) request.summaryOnly = false;
    return request.promise;
  };

  const listSummaries = createRolloutListIndex(projectRoot, historyRoots, projectHeaders, readSession);
  const listSessions = async (source = "all", archived = false, native) => withCurrentIndex(async () => {
    const headers = [...projectHeaders.values()].filter(header => header.archived === Boolean(archived)
      && (source === "all" || source === (header.cliVersion === "0.122.0" ? "happy" : "codex")));
    return listSummaries(headers, await native);
  });

  const listNativeSubagents = async (archived = false) => withCurrentIndex(async () => {
    return Promise.all([...projectHeaders.values()].filter(header => header.nativeSubagent && header.parentThreadId
      && header.archived === archived).map(async header => ({
      threadId: header.threadId, source: 'codex', title: header.title || `新对话 · ${header.threadId.slice(-6)}`,
      cwd: header.cwd, archived, nativeSubagent: true, parentThreadId: header.parentThreadId,
      updatedAt: (await fsp.stat(header.file)).mtime.toISOString(), messageCount: null,
    })));
  });

  const readLocalSession = async (threadId, source = "all", { before, beforeMessageId, cursor, limit, metadataOnly = false, includeEventTimes = false, historyFile, messageId, ordinaryOnly = false } = {}) => withCurrentIndex(async () => {
    for (const cached of headerCache.values()) if (cached.threadId === threadId && cached.error) {
      await addFile(cached.file);
      if (headerCache.get(cached.file)?.error) throw headerCache.get(cached.file).error;
    }
    let headers = [...projectHeaders.values()].filter(item => item.threadId === threadId);
    if (!headers.length || historyFile) {
      if (!headers.length) await reconcile();
      headers = [...projectHeaders.values()].filter(item => item.threadId === threadId);
      if (historyFile) {
        const recorded = await readHeader(await latestRolloutFile(historyFile), true);
        if (recorded && (recorded.threadId !== threadId || !sameProject(recorded.cwd))) {
          throw Object.assign(new Error("无权读取该项目的对话"), { statusCode: 403 });
        }
        if (recorded && !headers.some(item => item.file === recorded.file)) headers.push(recorded);
      }
    }
    if (!headers.length) {
      const known = [...headerCache.values()].find(item => item.threadId === threadId
        && [...historyRoots, ...archivedRoots].some(root => path.resolve(item.file).startsWith(path.resolve(root) + path.sep)));
      if (!known) return null;
      const header = await readHeader(known.file, true);
      if (!header) throw Object.assign(new Error("历史文件缺少有效的会话元数据"),{code:"invalid_history"});
      if (!sameProject(header.cwd)) throw Object.assign(new Error("无权读取该项目的对话"), { statusCode: 403 });
      headers = [header];
    }
    if (ordinaryOnly && (headers.length !== 1 || !canLocateMessages(headers[0]))) return null;
    if (messageId || ordinaryOnly) headers = await Promise.all(headers.map(async ({ file }) => {
      const current = await readHeader(file, true, await fsp.stat(file));
      if (!current || current.threadId !== threadId || !sameProject(current.cwd)) {
        throw Object.assign(new Error("无权读取该项目的对话"), { statusCode: 403 });
      }
      return current;
    }));
    if (ordinaryOnly && !canLocateMessages(headers[0])) return null;
    const files = await orderedRolloutFiles(headers.map(header => header.file));
    const byFile = new Map(headers.map(header => [header.file, header]));
    const ordered = await Promise.all(files.map(async file => ({ header: byFile.get(file), stat: await fsp.stat(file) })));
    const header = ordered.at(-1).header;
    const sourceRevision = ordered.map(({ stat }) => conversationSourceRevision(stat)).join('|');
    // revision 格式与 app-server store 的 conversationSourceRevision 保持一致（裸哈希、多文件以 | 连接），
    // 跨 store 比较同一会话的 revision 时必须相等；不要加私有前缀。
    if (metadataOnly) {
      if (ordinaryOnly) await verifyRevision(header.file, header.revision);
      return { id: threadId, path: header.file, paths: files, cwd: header.cwd, name: header.title, sourceRevision,
        ...(ordinaryOnly && { archived: header.archived, nativeSubagent: false }) };
    }
    let cold;
    if (messageId && ordered.length === 1 && !includeEventTimes && canLocateMessages(header)) {
      const { stat } = ordered[0];
      const sessionSource = header.cliVersion === "0.122.0" ? "happy" : "codex";
      if (source !== "all" && source !== sessionSource) return null;
      if (header.revision !== sourceRevision) await verifyRevision(header.file, header.revision);
      const rows = await readPositions(header, stat, sourceRevision);
      if (rows) {
        const row = rows.find(([id]) => id === messageId);
        let messages = [];
        if (row) {
          const [, turn, start, end, ordinal, sequence] = row;
          if (typeof turn === "string" && [start, end, ordinal, sequence].every(Number.isSafeInteger)
              && start >= 0 && start < end && end <= stat.size && ordinal >= 0 && sequence >= 0) {
            const chunk = await readAppend(header.file, start, end - start);
            const state = createSessionState(header);
            state.messageSequence = ordinal;
            const lines = chunk.toString("utf8").split("\n");
            if (chunk.length === end - start && lines.pop() === "") {
              for (const line of lines) processLine(state, line, registerMedia);
              const message = state.messages.find(message => message.id === messageId && message.turnId === turn);
              if (message) messages = [{ ...message, sequence }];
            }
          }
        }
        await verifyRevision(header.file, sourceRevision);
        if (!row || messages.length) return { threadId, source: sessionSource, sourceRevision,
          archived: header.archived, cwd: header.cwd, title: header.title, forkedFromId: header.forkedFromId,
          nativeSubagent: false, messageLookup: true, messages };
      }
      cold = await readSessionData(header, { transient: true });
    }
    const parts = cold ? [cold] : await Promise.all(ordered.map(({ header }, index) => {
      // A paginated edit keeps the old file intact. Parse only the inherited
      // bytes, without poisoning the full-file session or position caches.
      const base = ordered[index + 1]?.header.historyBase;
      const endByte = base?.end_byte_offset;
      return base?.thread_id === threadId && Number.isSafeInteger(endByte) && endByte >= 0
        ? readSessionData(header, { transient: true, endByte })
        : readSession(header);
    }));
    const after = await Promise.all(files.map(file => fsp.stat(file).then(conversationSourceRevision)));
    if (after.join('|') !== sourceRevision) throw Object.assign(new Error("对话更新中，请重试同步"), { statusCode: 409 });
    const messages = mergeMessages(parts.flatMap(part => part.messages));
    let session = { ...parts.at(-1), messages: messages.map((message, sequence) => ({ ...message, sequence })), messageCount: messages.length, sourceRevision };
    if (source !== "all" && session.source !== source) return null;
    if (cold?.located) session = {
      threadId, source: session.source, sourceRevision, archived: header.archived, cwd: header.cwd,
      title: header.title, forkedFromId: header.forkedFromId, nativeSubagent: false, messageLookup: true,
      messages: session.messages.filter(message => message.id === messageId),
    };
    delete session.located;
    if (includeEventTimes) session = { ...session, userMessageEvents: ordered.flatMap(({ header }, index) => parts[index].userMessageEvents ?? [...sessionCache.get(header.file).userMessageEvents.values()]) };
    return paginateRolloutSession(session, { before, beforeMessageId, cursor, limit });
  });

  const findSession = async (threadId, source, options) => {
    try { return await readLocalSession(threadId, source, options); }
    catch (error) {
      if (!onHistoryError || [403,404,409].includes(error?.statusCode)) throw error;
      onHistoryError(threadId,error);
      throw Object.assign(new Error("历史读取失败，请刷新对话后重试"), {statusCode:503});
    }
  };

  const close = () => {
    clearTimeout(reconcileTimer);
    clearInterval(fallbackTimer);
    watcher?.close();
  };

  return { listSessions, listNativeSubagents, findSession, getSessionResumeInfo: (id, options) => findSession(id, "all", { ...options, metadataOnly: true }), close };
};
