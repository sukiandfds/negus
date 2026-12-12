import { contentPreview } from "./content-preview.mjs";
import { shortConversationTitle } from './conversation-title.mjs';
import { codexMessageId, submissionIdOf, mergeIdentified } from "./message-identity.mjs";
import { latestRolloutFile, openRollout, orderedRolloutFiles } from './rollout-file.mjs';
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { blocksFromContent, messageFromItem, messagePreview, previewText } from "./content-blocks.mjs";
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

function distinctToolPreviews(previews, blocks, paths) {
  const images = blocks.filter(block => block.type === "file" && block.file?.mimeType?.startsWith("image/"));
  if (!images.length) return previews;
  const remaining = new Set(previews);
  for (const image of images) {
    const file = paths.get(image.source);
    let bytes;
    for (const preview of remaining) {
      if (preview.type !== "image") continue;
      if (preview.source === image.source) {
        remaining.delete(preview);
        continue;
      }
      if (!file || !/^data:image\/[^;,]+;base64,/iu.test(preview.source)) continue;
      const data = preview.source.slice(preview.source.indexOf(",") + 1);
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size !== Buffer.byteLength(data, "base64")) continue;
        bytes ??= fs.readFileSync(file);
        if (bytes.equals(Buffer.from(data, "base64"))) remaining.delete(preview);
      } catch {
        // A missing or unreadable delivery must not hide the tool preview.
        break;
      }
    }
  }
  return [...remaining];
}

export function paginateRolloutSession(session, { before, beforeMessageId, cursor, limit } = {}) {
  if (!limit) return session;
  const anchor = beforeMessageId ? session.messages.findIndex(message => message.id === beforeMessageId || message.itemId === beforeMessageId) : -1;
  if (beforeMessageId && anchor < 0) throw Object.assign(new Error("历史分页位置已变化，请刷新对话后重试"), { statusCode: 409 });
  if (cursor && !beforeMessageId) throw Object.assign(new Error("历史分页游标已变化，请刷新对话后重试"), { statusCode: 409 });
  const end = Math.min(anchor >= 0 ? anchor : Number.isSafeInteger(before) ? before : session.messages.length, session.messages.length);
  const start = Math.max(0, end - limit);
  return { ...session, messages: session.messages.slice(start, end), hasMore: start > 0, nextBefore: start || null };
}

export const createJsonlConversationStore = ({ sessionRoot, fallbackSessionRoots = [], projectRoot, projectRoots = [projectRoot], registerMedia, onChange }) => {
  const historyRoots = [...new Set([sessionRoot, ...fallbackSessionRoots])];
  const archivedRoots = historyRoots.map(root => path.join(path.dirname(root), 'archived_sessions'));
  const headerCache = new Map();
  const projectHeaders = new Map();
  const sessionCache = new Map();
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

  const createSessionState = (header) => ({
    ...header,
    offset: 0,
    carry: "",
    lastKey: "",
    messageSequence: 0,
    messages: [],
    userMessageEvents: new Map(),
    pendingAssistantMedia: [],
    decoder: new StringDecoder("utf8"),
  });

  const blockKey = (block) => `${block.type}:${block.source || block.text || ""}`;

  const mergeBlocks = (current, incoming) => {
    const seen = new Set(current.map(blockKey));
    return [...current, ...incoming.filter((block) => !seen.has(blockKey(block)))];
  };

  const processLine = (state, line) => {
    if (!line.trim()) return;
    try {
      const item = JSON.parse(line);
      const eventType = item.payload?.type;
      // A legacy visible event and its immediately following protocol output describe one item.
      // Only borrow its ID; raw model output never becomes visible conversation content.
      const legacy = state.legacyReply;
      state.legacyReply = null;
      if (legacy && !item.negusCopy && item.type === "response_item" && eventType === "message") {
        const p = item.payload;
        if (p.role === "assistant" && p.id && legacy.row.turnId && (p.phase || "final_answer") === (legacy.row.phase || "final_answer")
          && p.content?.length === 1 && p.content[0].type === "output_text" && p.content[0].text === legacy.raw) {
          Object.assign(legacy.row, { itemId: p.id, id: codexMessageId(legacy.row.turnId, p.id) });
        }
      }
      // 回执（UserMessage item_completed）只用于恢复消息时间戳，不是消息本体：
      // 必须先于下面的 legacy 跳过判断记录，否则 legacy 模式下回执永远记不上、steer 时间戳恢复失效。
      if (item.type === "event_msg" && item.payload?.type === "item_completed" && item.payload.item?.type === "UserMessage") {
        const event = item.payload;
        if (!state.userMessageEvents.has(JSON.stringify([event.turn_id, event.item.id]))) {
          const completed = new Date(event.completed_at_ms);
          const time = Number.isFinite(event.completed_at_ms) && Number.isFinite(completed.getTime()) ? completed.toISOString() : item.timestamp;
          if (time && Number.isFinite(Date.parse(time))) {
            const receipt = { itemId: event.item.id, submissionId: submissionIdOf(event.item), turnId: event.turn_id, createdAt: time };
            state.userMessageEvents.set(JSON.stringify([event.turn_id, event.item.id]), receipt);
          }
        }
      }
      const nativeRole = item.payload?.item?.type === "UserMessage" ? "user_message" : "agent_message";
      const copiedNative = state.copiedAt && item.timestamp < state.copiedAt
        && !state.copiedLegacy?.has(item.payload?.turn_id + ":" + nativeRole);
      if (item.type === "event_msg" && (state.historyMode === "paginated"
        ? ["user_message", "agent_message"].includes(eventType)
        : !copiedNative && eventType === "item_completed" && ["UserMessage", "AgentMessage"].includes(item.payload.item?.type))) return;
      if (item.type === "event_msg" && item.payload?.item?.type === "ContextCompaction" && item.payload.type === "item_completed") {
        const { turn_id, started_at_ms, completed_at_ms } = item.payload;
        // Codex exposes this operation as ContextCompaction, not as an assistant answer.
        state.messages = state.messages.filter(message => !(message.protocolTurnId === turn_id && message.role === "assistant"
          && message.phase === "final_answer" && Date.parse(message.createdAt) >= started_at_ms && Date.parse(message.createdAt) <= completed_at_ms));
        return;
      }
      if (item.type === "event_msg" && item.payload?.type === "task_started") state.currentTurnId = item.payload.turn_id;
      if (item.type === "event_msg" && ["task_complete", "turn_aborted"].includes(item.payload?.type)) {
        const turnId = item.payload.turn_id || state.currentTurnId;
        const hasFinalAnswer = state.messages.some(message => (message.protocolTurnId || message.turnId) === turnId
          && message.role === "assistant" && message.phase === "final_answer" && Boolean(message.text?.trim()));
        for (const previous of state.messages) {
          if (turnId && (previous.protocolTurnId || previous.turnId) === turnId) {
            previous.turnStatus = item.payload.type === "turn_aborted" ? "interrupted" : "completed";
            previous.turnHasFinalAnswer = hasFinalAnswer;
          }
        }
      }
      if (item?.type === "response_item" && item.payload?.type === "custom_tool_call_output") {
        const media = blocksFromContent(item.payload.output, registerMedia)
          .filter((block) => ["image", "audio", "video"].includes(block.type));
        state.pendingAssistantMedia = mergeBlocks(state.pendingAssistantMedia, media);
        return;
      }

      const paths = state.pendingAssistantMedia.length ? new Map() : null;
      const message = messageFromItem(item, paths ? source => {
        const media = registerMedia(source);
        if (media?.url) paths.set(media.url, source);
        return media;
      } : registerMedia);
      if (!message) return;
      const timestamp = Date.parse(item.timestamp || "");
      if (Number.isFinite(timestamp)) message.createdAt = new Date(timestamp).toISOString();
      if (message.role === "assistant" && (message.phase || "final_answer") === "final_answer" && state.pendingAssistantMedia.length) {
        const previews = distinctToolPreviews(state.pendingAssistantMedia, message.blocks, paths);
        message.blocks = mergeBlocks(message.blocks, previews);
        state.pendingAssistantMedia = [];
      }

      const messageIndex = state.messageSequence;
      state.messageSequence += 1;
      const itemId = message.itemId || item.id || item.payload?.id || item.payload?.client_id || "";
      const turnId = message.turnId || item.turnId || state.currentTurnId || "";
      if (state.currentTurnId) message.protocolTurnId = state.currentTurnId;
      if (turnId) {
        message.turnId = turnId;
        message.turnItemIndex = messageIndex;
        if (message.role === "user") {
          const previousReply = state.messages.findLast((entry) => entry.role === "assistant" && entry.turnId === turnId);
          if (previousReply) previousReply.superseded = true;
        }
      }
      const identity = itemId || `${item.timestamp || "unknown"}:${messageIndex}`;
      message.id = itemId && turnId ? codexMessageId(state.currentTurnId || turnId, itemId)
        : `jsonl:${encodeURIComponent(state.threadId)}:${encodeURIComponent(String(turnId || "unknown"))}:${encodeURIComponent(String(identity))}`;
      const event = state.userMessageEvents.get(JSON.stringify([turnId, itemId]));
      if (message.role === 'user' && event) Object.assign(message, { createdAt: event.createdAt, ...(event.submissionId ? { submissionId: event.submissionId } : {}) });
      const previous = state.messages.at(-1);
      const logicalKey = `${message.role}:${turnId}:${identity}:${item.timestamp || ""}`;
      if (previous?.role === message.role && previous.text === message.text && state.lastKey.startsWith(`${logicalKey}:`)) {
        previous.blocks = mergeBlocks(previous.blocks, message.blocks);
        state.lastKey = `${logicalKey}:${previous.blocks.map(blockKey).join("|")}`;
        return;
      }
      const key = `${logicalKey}:${message.blocks.map((block) => `${block.type}:${block.source || block.text || ""}`).join("|")}`;
      if (key !== state.lastKey) state.messages.push(message);
      state.lastKey = key;
      if (eventType === "agent_message" && !itemId) state.legacyReply = { row: message, raw: item.payload.message };
    } catch (error) { throw new Error(`历史记录解析失败：${path.basename(state.file)}：${error.message}`); }
  };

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

  const readSessionData = async (header) => {
    const stat = await fsp.stat(header.file);
    let size = stat.size;
    if (header.file.endsWith(".zst")) { const handle = await openRollout(header.file); size = (await handle.stat()).size; await handle.close(); }
    let state = sessionCache.get(header.file);
    if (!state || size < state.offset || (size === state.offset && state.modifiedAt !== stat.mtimeMs)) state = createSessionState(header);
    state.modifiedAt = stat.mtimeMs;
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
          processLine(state, lines[index]);
          if (index % 1024 === 1023) await new Promise(setImmediate);
        }
      }
      catch (error) { sessionCache.delete(header.file); throw error; }
    }
    sessionCache.set(header.file, state);

    const latestUser = state.messages.findLast((item) => item.role === "user")?.text || "";
    const latestAssistant = state.messages.findLast((item) => item.role === "assistant")?.text || "";
    return {
      threadId: state.threadId,
      sourceRevision: conversationSourceRevision(stat),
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

  const readSession = (header) => {
    if (!reading.has(header.file)) {
      const request = readSessionData(header).finally(() => reading.delete(header.file));
      reading.set(header.file, request);
    }
    return reading.get(header.file);
  };

  const listSessions = async (source = "all", archived = false) => withCurrentIndex(async () => {
    const sessions = await Promise.all([...projectHeaders.values()].map(readSession));
    return sessions
      .filter((session) => session.messages.length
        && Boolean(session.archived) === Boolean(archived)
        && (source === "all" || session.source === source))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  });

  const listNativeSubagents = async (archived = false) => withCurrentIndex(async () => {
    return Promise.all([...projectHeaders.values()].filter(header => header.nativeSubagent && header.parentThreadId
      && header.archived === archived).map(async header => ({
      threadId: header.threadId, source: 'codex', title: header.title || `新对话 · ${header.threadId.slice(-6)}`,
      cwd: header.cwd, archived, nativeSubagent: true, parentThreadId: header.parentThreadId,
      updatedAt: (await fsp.stat(header.file)).mtime.toISOString(), messageCount: null,
    })));
  });

  const findSession = async (threadId, source = "all", { before, beforeMessageId, cursor, limit, metadataOnly = false, includeEventTimes = false, historyFile } = {}) => withCurrentIndex(async () => {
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
      if (!header) throw new Error("历史文件缺少有效的会话元数据");
      if (!sameProject(header.cwd)) throw Object.assign(new Error("无权读取该项目的对话"), { statusCode: 403 });
      headers = [header];
    }
    const files = await orderedRolloutFiles(headers.map(header => header.file));
    const ordered = await Promise.all(files.map(async file => ({ header: headers.find(header => header.file === file), stat: await fsp.stat(file) })));
    const header = ordered.at(-1).header;
    const fileRevision = ordered.map(({ stat }) => conversationSourceRevision(stat)).join('|');
    // revision 格式与 app-server store 的 conversationSourceRevision 保持一致（裸哈希、多文件以 | 连接），
    // 跨 store 比较同一会话的 revision 时必须相等；不要加私有前缀。
    const sourceRevision = fileRevision;
    if (metadataOnly) return { id: threadId, path: header.file, paths: files, cwd: header.cwd, name: header.title, sourceRevision };
    const parts = await Promise.all(ordered.map(({ header }) => readSession(header)));
    const after = await Promise.all(files.map(file => fsp.stat(file).then(conversationSourceRevision)));
    if (after.join('|') !== fileRevision) throw Object.assign(new Error("对话更新中，请重试同步"), { statusCode: 409 });
    const messages = mergeIdentified(parts.flatMap(part => part.messages), (previous, latest) =>
      previous.submissionId && !latest.submissionId ? { ...latest, submissionId: previous.submissionId } : latest);
    let session = { ...parts.at(-1), messages: messages.map((message, sequence) => ({ ...message, sequence })), messageCount: messages.length, sourceRevision };
    if (source !== "all" && session.source !== source) return null;
    if (includeEventTimes) session = { ...session, userMessageEvents: ordered.flatMap(({ header }) => [...sessionCache.get(header.file).userMessageEvents.values()]) };
    return paginateRolloutSession(session, { before, beforeMessageId, cursor, limit });
  });

  const close = () => {
    clearTimeout(reconcileTimer);
    clearInterval(fallbackTimer);
    watcher?.close();
  };

  return { listSessions, listNativeSubagents, findSession, getSessionResumeInfo: (id, options) => findSession(id, "all", { ...options, metadataOnly: true }), close };
};
