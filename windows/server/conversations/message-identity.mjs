// Compare messages inside one conversation/room. Text and turn ID alone are never identities.
export const codexMessageId = (turnId, itemId) => `codex:${encodeURIComponent(turnId || "unknown")}:${encodeURIComponent(itemId)}`;
const prefix = "optimistic-";
export const optimisticMessageId = submissionId => prefix + submissionId;
export const isOptimisticId = id => typeof id === "string" && id.startsWith(prefix);
export const optimisticSubmissionId = id => isOptimisticId(id) ? id.slice(prefix.length) : "";
export const submissionIdOf = value => value.submissionId || value.clientMessageId
  || value.clientUserMessageId || value.client_user_message_id || value.clientId || value.client_id
  || (value.role === "user" ? optimisticSubmissionId(value.id) : "");
export const isRestartContinuation = value => {
  const id = typeof value === "string" ? value : submissionIdOf(value || {});
  return id.startsWith("restart:");
};
export const isRestartContinuationMessage = message =>
  message?.role === "user" && isRestartContinuation(message);

export const protocolUserSubmission = item => item?.type === "userMessage" ? submissionIdOf(item) : "";
export const containsSubmittedInput = (items, submissionId) =>
  Boolean(submissionId && items?.some(item => protocolUserSubmission(item) === submissionId));

export const clientKey = m => {
  const id = submissionIdOf(m);
  return id && JSON.stringify(["send", m.clientMessageId ? m.authorId : m.role, id]);
};
export function sameSubmission(left, right) {
  const key = clientKey(left);
  return Boolean(key && key === clientKey(right));
}
const keys = m => [m.id && JSON.stringify(["id", m.id]), clientKey(m),
  m.workId && JSON.stringify(["work", m.workId, m.itemId || null])].filter(Boolean);
// Prefer the first row in history when different aliases point at different messages.
export function indexMessages(messages, { includeWork = false } = {}) {
  const positions = new Map();
  const aliases = message => includeWork ? keys(message) : [
    JSON.stringify(["id", message.id]), clientKey(message),
  ].filter(Boolean);
  const add = (message, index) => {
    for (const key of aliases(message)) if (!positions.has(key)) positions.set(key, index);
  };
  messages.forEach(add);
  const find = message => {
    let first = messages.length;
    for (const key of aliases(message)) first = Math.min(first, positions.get(key) ?? first);
    return messages[first];
  };
  return { add, find };
}

// A receipt can connect a local placeholder and a protocol item already in the list.
export function mergeIdentified(messages, resolve) {
  const positions = new Map(), rows = [];
  for (const message of messages) {
    const aliases = keys(message);
    const hits = [...new Set(aliases.map(k => positions.get(k)).filter(Boolean))].sort((a,b) => a.index-b.index);
    const row = hits[0] || { index: rows.length, aliases: new Set(), value: message };
    if (!hits.length) rows.push(row);
    for (const other of hits.slice(1)) {
      row.value = resolve(row.value, other.value);
      for (const key of other.aliases) { row.aliases.add(key); positions.set(key, row); }
      rows[other.index] = null;
    }
    if (hits.length) row.value = resolve(row.value, message);
    for (const key of aliases) { positions.set(key, row); row.aliases.add(key); }
  }
  return rows.filter(Boolean).map(row => row.value);
}

// A native item ID belongs to its turn; a client receipt identifies a particular send.
export const receiptMatches = (message, receipt) => message.turnId === receipt.turnId
  && Boolean((message.itemId && message.itemId === receipt.itemId)
    || (submissionIdOf(message) && submissionIdOf(message) === submissionIdOf(receipt)));
