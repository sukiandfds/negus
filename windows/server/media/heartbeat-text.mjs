export const QUIET_HEARTBEAT_TEXT = "Heartbeat completed quietly.";

const tagValue = (source, name) => {
  const match = new RegExp(`<${name}>\\s*([\\s\\S]*?)\\s*</${name}>`, "i").exec(source);
  if (!match) return null;
  return match[1].trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/u, "$1").trim();
};

const lastHeartbeat = (text) => Array.from(text.matchAll(/<heartbeat>[\s\S]*?<\/heartbeat>/giu)).at(-1)?.[0] ?? null;

const textOutsideHeartbeat = (text) => text
  .replace(/```(?:xml)?\s*<heartbeat>[\s\S]*?<\/heartbeat>\s*```/giu, "")
  .replace(/<heartbeat>[\s\S]*?<\/heartbeat>/giu, "")
  .trim();

export function parseHeartbeatUser(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("<heartbeat>") || !trimmed.endsWith("</heartbeat>")) return null;
  const currentTimeIso = tagValue(trimmed, "current_time_iso");
  const instructions = tagValue(trimmed, "instructions");
  if (currentTimeIso == null || instructions == null) return null;
  return {
    automationId: tagValue(trimmed, "automation_id"),
    currentTimeIso,
    instructions,
  };
}

export function heartbeatAssistantText(text) {
  const trimmed = text.trim();
  const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/u)?.[1]?.trim() ?? trimmed;
  if (cdata === "DONT_NOTIFY") return QUIET_HEARTBEAT_TEXT;

  const block = lastHeartbeat(trimmed);
  const decision = block?.match(/<decision>\s*(NOTIFY|DONT_NOTIFY)\s*<\/decision>/iu)?.[1]?.toUpperCase();
  if (block && (decision === "NOTIFY" || decision === "DONT_NOTIFY")) {
    const outside = textOutsideHeartbeat(trimmed);
    const message = tagValue(block, "message") ?? "";
    if (outside) return outside;
    if (message) return message;
    return decision === "DONT_NOTIFY" ? QUIET_HEARTBEAT_TEXT : "";
  }

  if (!/<heartbeat[\s>]/iu.test(trimmed)) return null;
  const outside = trimmed
    .replace(/```(?:xml)?\s*<heartbeat>[\s\S]*?<\/heartbeat>\s*```/giu, "")
    .replace(/<heartbeat>[\s\S]*?<\/heartbeat>/giu, "")
    .replace(/<heartbeat[\s\S]*$/iu, "")
    .trim();
  const message = tagValue(trimmed, "message") ?? "";
  if (outside || message) return outside || message;
  return "";
}


const isHeartbeatMarkdown = (text) => Boolean(parseHeartbeatUser(text)) || heartbeatAssistantText(text) !== null;

function replaceHeartbeatMarkdown(message, text) {
  if (!message.blocks?.length) return { ...message, text };
  let replaced = false;
  const blocks = [];
  for (const block of message.blocks) {
    if (block.type !== "markdown" || !isHeartbeatMarkdown(block.text)) {
      blocks.push(block);
      continue;
    }
    if (!replaced && text) blocks.push({ ...block, text });
    replaced = true;
  }
  if (!replaced && text) blocks.unshift({ id: `${message.id}-heartbeat`, type: "markdown", text });
  return { ...message, text, blocks };
}

export function presentConversationMessage(message) {
  if (!message.text) return { message, user: null, assistantText: null };
  if (message.role === "user") {
    const user = parseHeartbeatUser(message.text);
    if (!user) return { message, user: null, assistantText: null };
    return { message: replaceHeartbeatMarkdown(message, user.instructions), user, assistantText: null };
  }
  const assistantText = heartbeatAssistantText(message.text);
  if (assistantText === null) return { message, user: null, assistantText: null };
  return { message: replaceHeartbeatMarkdown(message, assistantText), user: null, assistantText };
}
