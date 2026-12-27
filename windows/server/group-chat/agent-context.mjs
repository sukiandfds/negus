import { mentionedAgentIds } from "./mentions.mjs";
import { safeSequence } from "./message-history.mjs";
import { visibleMessageText } from "./discussion-prompt.mjs";

const budget = 48000;
const decision = /决定|确定|要求|必须|禁止|保留|不要|改为|改成|取消|更正|撤回|最终|确认|改口|作废|instead|must|decision/iu;
const renderCost = (message, agentId) => (message.contextExcerpt || visibleMessageText(message, agentId)).length + 2;

// Keep source order and exact wording. Prefer corrections inside long messages
// over a blind head-only truncation, without another inference or stored summary.
function excerpt(message, agentId, width) {
  const text = String(message.text || "").trim();
  const hits = [...text.matchAll(new RegExp(decision.source, "giu"))];
  const anchors = [...new Set([hits[0]?.index, hits.at(-1)?.index].filter(Number.isInteger))];
  const span = Math.max(48, Math.floor(width / (anchors.length + 2)));
  const starts = [0, ...anchors.map(index => Math.max(0, index - 12)), Math.max(0, text.length - span)];
  const slices = [];
  let end = 0;
  for (const start of starts.sort((a, b) => a - b)) {
    if (start > end) slices.push("…");
    slices.push(text.slice(Math.max(end, start), start + span));
    end = start + span;
  }
  const contextExcerpt = visibleMessageText({
    ...message, text: "【摘录】" + slices.join(""),
    attachments: message.attachments?.slice(0, 1),
  }, agentId);
  return { ...message, contextExcerpt };
}

function selectContextMessages(pool, assignment, quote, agentId) {
  const selected = new Map();
  let left = budget;
  const include = message => {
    if (!message || selected.has(message.id)) return;
    selected.set(message.id, message);
    left -= renderCost(message, agentId);
  };
  include(assignment);
  include(quote);
  let fullCost = 0;
  for (const message of pool) {
    if (!selected.has(message.id)) fullCost += renderCost(message, agentId);
    if (fullCost > left) break;
  }
  if (fullCost <= left) {
    pool.forEach(include);
    return selected;
  }
  // Reserve a recent verbatim tail, then spend the rest on the oldest unread
  // prefix. Pinned entries beyond a gap never acknowledge that gap.
  const recentBudget = Math.floor(left / 3);
  let recent = 0;
  for (let i = pool.length - 1; i >= 0; i--) {
    const message = pool[i];
    if (selected.has(message.id)) continue;
    recent += renderCost(message, agentId);
    if (recent > recentBudget) {
      if (recent === renderCost(message, agentId)) include(excerpt(message, agentId, 600));
      break;
    }
    include(message);
  }
  // A later correction may be outside both the contiguous prefix and the tail.
  const priorityFloor = left * 0.8;
  for (let i = pool.length - 1; i >= 0 && left > priorityFloor; i--) {
    const message = pool[i];
    if (selected.has(message.id) || message.type !== "human" || !decision.test(message.text)) continue;
    include(renderCost(message, agentId) <= 600 ? message : excerpt(message, agentId, 400));
  }
  const width = Math.max(56, Math.min(480, Math.floor(left / Math.max(1, pool.length)) - 100));
  for (const message of pool) {
    if (selected.has(message.id)) continue;
    const cost = renderCost(message, agentId);
    const entry = cost > width + 96 ? excerpt(message, agentId, width) : message;
    const best = renderCost(entry, agentId) < cost ? entry : message;
    if (renderCost(best, agentId) > left) break;
    include(best);
  }
  return selected;
}

export function createAgentContext({ history, agents, agentContextSequences, acceptedByAgent = new Map() }) {
  const messageTargetsAgent = (message, agentId) => {
    if (message?.type !== "human" && message?.type !== "agent") return false;
    if (message.type === "agent" && (message.agentId === agentId || message.authorId === agentId)) return false;
    if (Array.isArray(message.targetAgentIds) && message.targetAgentIds.includes(agentId)) return true;
    const agent = agents.get(agentId);
    return Boolean(agent) && mentionedAgentIds(message.text, [agent]).includes(agentId);
  };

  return (agentId, { assignmentId = "" } = {}) => {
    const afterSequence = agentContextSequences.get(agentId) || 0;
    const firstParticipation = afterSequence === 0;
    const accepted = acceptedByAgent.get(agentId);
    const available = history.after(afterSequence)
      .filter(message => !accepted?.has(message.id))
      .sort((a, b) => a.sequence - b.sequence);
    const requestedId = String(assignmentId || "").trim().slice(0, 80);
    const explicit = requestedId ? history.get(requestedId) : null;
    const explicitPending = explicit && explicit.sequence > afterSequence && !accepted?.has(explicit.id) ? explicit : null;
    let assignment = null;
    if (explicitPending && (explicitPending.type === "human" || messageTargetsAgent(explicitPending, agentId))) assignment = explicitPending;
    else if (explicit) {
      assignment = available.find((message) => message.sequence > explicit.sequence
        && message.type === "agent"
        && messageTargetsAgent(message, agentId)) || null;
    } else {
      assignment = available.findLast((message) => messageTargetsAgent(message, agentId)) || null;
    }
    const isNextTask = message => message.type === "human" && message.id !== assignment?.id
      && (!assignment || message.sequence > assignment.sequence) && messageTargetsAgent(message, agentId);
    const nextUserTask = available.find(isNextTask);
    const pool = nextUserTask
      ? available.filter((message) => message.sequence < nextUserTask.sequence)
      : available;
    const quotedId = String(assignment?.replyTo?.id || "").trim().slice(0, 80);
    const quote = quotedId ? history.get(quotedId) : null;
    const selected = selectContextMessages(pool, assignment, quote, agentId);
    const messages = pool.map(message => selected.get(message.id)).filter(Boolean);
    const quotedMessage = quote && !messages.includes(quote) ? quote : null;
    let throughSequence = afterSequence;
    for (const message of pool) {
      if (!selected.has(message.id)) break;
      throughSequence = safeSequence(message.sequence);
    }
    const heldBackCount = nextUserTask
      ? available.reduce((count, message) => count + Number(message.sequence >= nextUserTask.sequence && isNextTask(message)), 0)
      : 0;
    return {
      afterSequence,
      throughSequence,
      firstParticipation,
      assignment,
      quotedMessage,
      messages,
      omittedMessageCount: Math.max(0, pool.length - messages.length),
      heldBackCount,
      totalMessageCount: pool.length,
    };
  };
}
