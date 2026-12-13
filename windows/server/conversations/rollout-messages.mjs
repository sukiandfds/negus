import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { codexMessageId, submissionIdOf } from "./message-identity.mjs";
import { blocksFromContent, messageFromItem } from "./content-blocks.mjs";

function distinctToolPreviews(previews, blocks, paths) {
  const images = blocks.filter(block => block.type === "file" && block.file?.mimeType?.startsWith("image/"));
  if (!images.length) return previews;
  const remaining = new Set(previews);
  for (const image of images) {
    const file = paths.get(image.source);
    let bytes, stat;
    for (const preview of remaining) {
      if (preview.type !== "image") continue;
      if (preview.source === image.source) {
        remaining.delete(preview);
        continue;
      }
      if (!file || !/^data:image\/[^;,]+;base64,/iu.test(preview.source)) continue;
      const data = preview.source.slice(preview.source.indexOf(",") + 1);
      try {
        stat ??= fs.statSync(file);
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

export const createSessionState = (header) => ({
  ...header,
  offset: 0,
  carry: "",
  lastKey: "",
  messageSequence: 0,
  messages: [],
  userMessageEvents: new Map(),
  pendingAssistantMedia: [],
  byTurn: new Map(),
  lastReply: new Map(),
  decoder: new StringDecoder("utf8"),
});

const blockKey = (block) => `${block.type}:${block.source || block.text || ""}`;

const mergeBlocks = (current, incoming) => {
  const seen = new Set(current.map(blockKey));
  return [...current, ...incoming.filter((block) => !seen.has(blockKey(block)))];
};

export const processLine = (state, line, registerMedia) => {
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
      const key = JSON.stringify([event.turn_id, event.item.id]);
      if (!state.userMessageEvents.has(key)) {
        const completed = new Date(event.completed_at_ms);
        const time = Number.isFinite(event.completed_at_ms) && Number.isFinite(completed.getTime()) ? completed.toISOString() : item.timestamp;
        if (time && Number.isFinite(Date.parse(time))) {
          const receipt = { itemId: event.item.id, submissionId: submissionIdOf(event.item), turnId: event.turn_id, createdAt: time };
          state.userMessageEvents.set(key, receipt);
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
      state.byTurn.set(turn_id, state.messages.filter(message => (message.protocolTurnId || message.turnId) === turn_id));
      state.lastReply.clear();
      for (const message of state.messages) if (message.role === "assistant") state.lastReply.set(message.turnId, message);
      return;
    }
    if (item.type === "event_msg" && item.payload?.type === "task_started") state.currentTurnId = item.payload.turn_id;
    if (item.type === "event_msg" && ["task_complete", "turn_aborted"].includes(item.payload?.type)) {
      const turnId = item.payload.turn_id || state.currentTurnId;
      const rows = state.byTurn.get(turnId) || [];
      const hasFinalAnswer = rows.some(message => message.role === "assistant"
        && message.phase === "final_answer" && Boolean(message.text?.trim()));
      for (const message of rows) {
        message.turnStatus = eventType === "turn_aborted" ? "interrupted" : "completed";
        message.turnHasFinalAnswer = hasFinalAnswer;
      }
      return;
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
        const previousReply = state.lastReply.get(turnId);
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
    const key = `${logicalKey}:${message.blocks.map(blockKey).join("|")}`;
    if (key !== state.lastKey) {
      state.messages.push(message);
      if (message.role === "assistant") state.lastReply.set(turnId, message);
      const protocolTurn = message.protocolTurnId || turnId;
      if (protocolTurn) {
        if (!state.byTurn.has(protocolTurn)) state.byTurn.set(protocolTurn, []);
        state.byTurn.get(protocolTurn).push(message);
      }
    }
    state.lastKey = key;
    if (eventType === "agent_message" && !itemId) state.legacyReply = { row: message, raw: item.payload.message };
  } catch (error) { throw new Error(`历史记录解析失败：${path.basename(state.file)}：${error.message}`); }
};
