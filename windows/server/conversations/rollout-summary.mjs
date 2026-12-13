import { latestRolloutFile, openRollout } from "./rollout-file.mjs";
import { messageFromItem, messagePreview } from "./content-blocks.mjs";

const isAssistantReplyRecord = (item) => {
  const payload = item?.payload || {};
  const type = item?.type;
  const payloadType = payload.type;
  const role = payload.role;
  const phase = payload.phase;
  return (type === "event_msg" && payloadType === "agent_message" && phase === "final_answer")
    || (type === "response_item" && payloadType === "message" && role === "assistant" && (!phase || phase === "final_answer"));
};

const isConversationMessageRecord = item => item.negusCopy || (item.type === "event_msg"
  && (["user_message", "agent_message"].includes(item.payload?.type)
    || (item.payload?.type === "item_completed" && ["UserMessage", "AgentMessage"].includes(item.payload.item?.type))));

// Lifecycle records can arrive after a different turn: only their turn ID owns the outcome.
const successfulSettingsFromRecords = (records) => {
  const turns = new Map();
  let active, latest;
  const turnFor = id => {
    if (!turns.has(id)) turns.set(id, { id });
    return turns.get(id);
  };
  for (const [index, item] of records.reverse().entries()) {
    const payload = item.payload || {};
    const id = payload.turn_id || payload.internal_chat_message_metadata_passthrough?.turn_id;
    const event = item.type === 'event_msg' ? payload.type : '';
    if (event === 'task_started') {
      active = id ? turnFor(id) : turnFor(Symbol());
      active.lifecycle = true;
    } else if (['task_complete', 'turn_aborted', 'turn_completed'].includes(event)) {
      const turn = id ? turnFor(id) : active;
      if (turn) {
        turn.lifecycle = true;
        turn.terminal = event !== 'turn_aborted' && !payload.error && (!payload.status || payload.status === 'completed');
      }
    } else if (item.type === 'turn_context') {
      active = id ? turnFor(id) : active?.lifecycle && active.terminal === undefined ? active : turnFor(Symbol());
      active.settings = { model: payload.model, reasoningEffort: payload.effort || payload.reasoning_effort || '' };
    } else if (isAssistantReplyRecord(item)) {
      // Old contexts have no ID; an identified reply supplies it when no start was recorded.
      if (id && active && typeof active.id === 'symbol' && !active.lifecycle && !turns.has(id)) {
        turns.delete(active.id); active.id = id; turns.set(id, active);
      }
      const turn = id ? turnFor(id) : active;
      if (turn) turn.reply = index;
    }
  }
  for (const turn of turns.values()) {
    if (turn.settings?.model && turn.reply !== undefined && (!turn.lifecycle || turn.terminal === true)
      && (!latest || turn.reply > latest.reply)) latest = turn;
  }
  return latest?.settings || '';
};

export const latestAssistantReplyAtFromRollout = async (file, readSettings = false, includeMessage = false, exactFile = false) => {
  if (readSettings !== true) return readRolloutSummary(file, readSettings, includeMessage, exactFile);
  // Files already follow the history reader's stable order; reduce once across the entire conversation.
  const files = Array.isArray(file) ? [...file].reverse() : [file];
  const records = [];
  for (const source of files) {
    for (const record of await readRolloutSummary(source, true, false, Array.isArray(file) || exactFile)) records.push(record);
  }
  return successfulSettingsFromRecords(records);
};

const readRolloutSummary = async (file, readSettings, includeMessage, exactFile) => {
  if (!file || typeof file !== "string") return "";
  let handle;
  try {
    if (!exactFile) file = await latestRolloutFile(file);
    handle = await openRollout(file);
    const stat = await handle.stat();
    const chunkSize = 256 * 1024;
    const maxBytes = readSettings ? stat.size : 4 * 1024 * 1024;
    let end = stat.size;
    let scanned = 0;
    let carry = "";
    let foundReply = false;
    const successRecords = [];
    let usage;
    let latestSettings;
    while (end > 0 && scanned < maxBytes) {
      const length = Math.min(chunkSize, end);
      const start = end - length;
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      end = start;
      scanned += length;
      const lines = `${buffer.toString("utf8")}${carry}`.split(/\r?\n/u);
      carry = start > 0 ? (lines.shift() || "") : "";
      let latestMs = Number.NEGATIVE_INFINITY;
      let latest = "";
      for (const line of readSettings ? lines.reverse() : lines) {
        if (!line.trim()) continue;
        let item;
        try { item = JSON.parse(line); } catch { continue; }
        if (readSettings) {
          if (readSettings === true) {
            if (item.type === 'turn_context' || isAssistantReplyRecord(item)
              || (item.type === 'event_msg' && ['task_started', 'task_complete', 'turn_aborted', 'turn_completed'].includes(item.payload?.type))) successRecords.push(item);
            continue;
          }
          const info = item.type === "event_msg" && item.payload?.type === "token_count" ? item.payload.info : null;
          if (readSettings === "latest" && !usage && Number.isFinite(info?.last_token_usage?.total_tokens)
            && info.last_token_usage.total_tokens >= 0 && Number.isFinite(info.model_context_window) && info.model_context_window > 0) {
            usage = { usedTokens: info.last_token_usage.total_tokens, contextWindow: info.model_context_window };
            if (latestSettings) return { ...latestSettings, usage };
          }
          if (isAssistantReplyRecord(item)) foundReply = true;
          if (readSettings === "latest" && item.type === "turn_context" && item.payload?.model && !usage) {
            if (latestSettings && latestSettings.model !== item.payload.model) return latestSettings;
            latestSettings ||= { model: item.payload.model, reasoningEffort: item.payload.effort || item.payload.reasoning_effort || "" };
            continue;
          }
          if ((foundReply || readSettings === "latest") && item.type === "turn_context" && item.payload?.model) return {
            model: item.payload.model, reasoningEffort: item.payload.effort || item.payload.reasoning_effort || "",
            ...(usage ? { usage } : {}),
          };
          continue;
        }
        if (!isConversationMessageRecord(item)) continue;
        const message = includeMessage ? messageFromItem(item, () => null) : null;
        if (includeMessage && !message) continue;
        const parsed = Date.parse(item.timestamp || "");
        if (!Number.isFinite(parsed) || parsed < latestMs) continue;
        latestMs = parsed;
        latest = includeMessage ? { updatedAt: new Date(parsed).toISOString(), latestMessage: messagePreview(message) } : new Date(parsed).toISOString();
      }
      if (latest) return latest;
    }
    return readSettings === true ? successRecords : latestSettings || "";
  } catch {
    return "";
  } finally {
    await handle?.close?.().catch(() => {});
  }
};
