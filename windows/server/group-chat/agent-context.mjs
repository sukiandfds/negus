import { mentionedAgentIds } from "./mentions.mjs";
import { safeSequence } from "./message-history.mjs";

// Keep each Agent turn bounded even when a room has a long-lived public history.
// The full history remains available through getMessagePage()/the history API.
const agentContextMessageLimit = 80;
const initialContextMessageLimit = 12;
const agentContextCharacterLimit = 48000;
const messageCharacters = (message) => String(message?.text || "").length
  + (Array.isArray(message?.attachments)
    ? message.attachments.reduce((sum, file) => sum + String(file?.name || "").length, 0)
    : 0);
const promptTextCap = 6000;
const countedCharacters = (message) => Math.min(messageCharacters(message), promptTextCap);
const selectContextMessages = (available, assignment, messageLimit) => {
  if (!available.length) return [];
  const newest = available.at(-1);
  const pinned = [];
  if (assignment) pinned.push(assignment);
  if (newest && newest.id !== assignment?.id) pinned.push(newest);
  const selectedIds = new Set(pinned.map((message) => message.id));
  let characterCount = pinned.reduce((sum, message) => sum + countedCharacters(message), 0);
  let added = 0;
  const room = Math.max(0, messageLimit - pinned.length);
  for (let index = available.length - 1; index >= 0 && added < room; index -= 1) {
    const candidate = available[index];
    if (selectedIds.has(candidate.id)) continue;
    const chars = countedCharacters(candidate);
    if (characterCount > 0 && characterCount + chars > agentContextCharacterLimit) break;
    characterCount += chars;
    selectedIds.add(candidate.id);
    added += 1;
  }
  return available.filter((message) => selectedIds.has(message.id));
};

export function createAgentContext({ history, agents, agentContextSequences }) {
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
    const messageLimit = firstParticipation ? initialContextMessageLimit : agentContextMessageLimit;
    const available = history.after(afterSequence);
    const requestedId = String(assignmentId || "").trim().slice(0, 80);
    const explicit = requestedId ? history.get(requestedId) : null;
    const explicitPending = explicit && explicit.sequence > afterSequence ? explicit : null;
    let assignment = null;
    if (explicitPending && messageTargetsAgent(explicitPending, agentId)) assignment = explicitPending;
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
    const selected = selectContextMessages(
      pool,
      assignment && pool.some((message) => message.id === assignment.id) ? assignment : null,
      messageLimit,
    );
    const quotedId = String(assignment?.replyTo?.id || "").trim().slice(0, 80);
    const quotedInView = quotedId && selected.some((message) => message.id === quotedId);
    const quotedMessage = quotedId && !quotedInView
      ? history.get(quotedId)
      : null;
    const throughSequence = pool.reduce((latest, message) => Math.max(latest, safeSequence(message.sequence)), afterSequence);
    const omittedBeforeCount = selected.length
      ? pool.reduce((count, message) => count + Number(message.sequence < selected[0].sequence), 0)
      : pool.length;
    const heldBackCount = nextUserTask
      ? available.reduce((count, message) => count + Number(message.sequence >= nextUserTask.sequence && isNextTask(message)), 0)
      : 0;
    return {
      afterSequence,
      throughSequence,
      firstParticipation,
      assignment,
      quotedMessage,
      messages: selected,
      omittedMessageCount: Math.max(0, pool.length - selected.length),
      omittedBeforeCount,
      heldBackCount,
      totalMessageCount: pool.length,
    };
  };
}
