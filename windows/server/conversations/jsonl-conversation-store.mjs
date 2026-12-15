import { createRolloutListIndex } from "./rollout-list-index.mjs";
import { contentPreview } from "./content-preview.mjs";
import { shortConversationTitle } from './conversation-title.mjs';
import { createSessionState, processLine } from "./rollout-messages.mjs";
import { mergeIdentified } from "./message-identity.mjs";
import { latestRolloutFile, openRollout, orderedRolloutFiles } from './rollout-file.mjs';
import fs from "node:fs";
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

  const sameProject = (cwd) => {
    if (!cwd) return false;
    try {
      const resolved = path.resolve(cwd).toLowerCase();
      return projectRoots.some((root) => path.resolve(root).toLowerCase() === resolved);
    } catch { return false; }
  };

  const isArchivedFile = (file) => {
    const candidate = path.resolve(file).toLowerCase();
    return archivedRoots.some(directory => {
      const root = path.resolve(directory).toLowerCase();
      return candidate === root || candidate.startsWith(`${root}${path.sep}`);
    });
  };

  const readHeader = async (file, refresh = false) => {
    if (!refresh && headerCache.has(file)) return headerCache.get(file);
    let handle;
    try {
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
              file,
              cwd: item.payload?.cwd || "",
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

  const readSessionData = async (header, request) => {
    const stat = await fsp.stat(header.file);
    let size = stat.size;
    if (header.file.endsWith(".zst")) { const handle = await openRollout(header.file); size = (await handle.stat()).size; await handle.close(); }
    let state = sessionCache.get(header.file) || recentPreviews.get(header.file);
    recentPreviews.delete(header.file);
    const revision = conversationSourceRevision(stat);
    if (!state || state.inode !== stat.ino || size < state.offset || (size === state.offset && state.revision !== revision)) {
      state = createSessionState(header);
    }
    state.inode = stat.ino;
    state.revision = revision;
    const appended = await readAppend(header.file, state.offset, size - state.offset);
    state.offset += appended.length;
    if (appended.length) {
      const lines = (state.carry + state.decoder.write(appended)).split(/\r?\n/u);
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
        for (let index = 0; index < lines.length; index++) {
          processLine(state, lines[index], registerMedia);
          if (index % 1024 === 1023) await new Promise(setImmediate);
        }
      }
      catch (error) { sessionCache.delete(header.file); throw error; }
    }
    if (request.summaryOnly && !sessionCache.has(header.file)) {
      // Keep the incremental parser for a few active files, never the entire catalog.
      recentPreviews.set(header.file, state);
      if (recentPreviews.size > 4) recentPreviews.delete(recentPreviews.keys().next().value);
    } else sessionCache.set(header.file, state);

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

  const readLocalSession = async (threadId, source = "all", { before, beforeMessageId, cursor, limit, metadataOnly = false, includeEventTimes = false, historyFile } = {}) => withCurrentIndex(async () => {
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
    const files = await orderedRolloutFiles(headers.map(header => header.file));
    const byFile = new Map(headers.map(header => [header.file, header]));
    const ordered = await Promise.all(files.map(async file => ({ header: byFile.get(file), stat: await fsp.stat(file) })));
    const header = ordered.at(-1).header;
    const sourceRevision = ordered.map(({ stat }) => conversationSourceRevision(stat)).join('|');
    // revision 格式与 app-server store 的 conversationSourceRevision 保持一致（裸哈希、多文件以 | 连接），
    // 跨 store 比较同一会话的 revision 时必须相等；不要加私有前缀。
    if (metadataOnly) return { id: threadId, path: header.file, paths: files, cwd: header.cwd, name: header.title, sourceRevision };
    const parts = await Promise.all(ordered.map(({ header }) => readSession(header)));
    const after = await Promise.all(files.map(file => fsp.stat(file).then(conversationSourceRevision)));
    if (after.join('|') !== sourceRevision) throw Object.assign(new Error("对话更新中，请重试同步"), { statusCode: 409 });
    const messages = mergeIdentified(parts.flatMap(part => part.messages), (previous, latest) =>
      previous.submissionId && !latest.submissionId ? { ...latest, submissionId: previous.submissionId } : latest);
    let session = { ...parts.at(-1), messages: messages.map((message, sequence) => ({ ...message, sequence })), messageCount: messages.length, sourceRevision };
    if (source !== "all" && session.source !== source) return null;
    if (includeEventTimes) session = { ...session, userMessageEvents: ordered.flatMap(({ header }) => [...sessionCache.get(header.file).userMessageEvents.values()]) };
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
