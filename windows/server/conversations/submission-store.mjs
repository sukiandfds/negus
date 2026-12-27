import { optimisticMessageId } from "./message-identity.mjs";
import { cloneJson, createJsonWriter, readStateFileSync } from "../persistence/json-file.mjs";

const maxEntries = 500;
const defaultTtlMs = 24 * 60 * 60 * 1000;

export const createSubmissionStore = ({ stateFile = "", ttlMs = defaultTtlMs, onInterruptedSteer } = {}) => {
  const submissions = new Map();
  const restored = new WeakSet();
  let persistTimer;

  const removeExpired = () => {
    const now = Date.now();
    for (const [submissionId, entry] of submissions) {
      if (Date.parse(entry.expiresAt || "") <= now) submissions.delete(submissionId);
    }
  };

  if (stateFile) {
    const stored = readStateFileSync(stateFile, { submissions: [] },
      state => Array.isArray(state.submissions) && state.submissions.every(entry =>
        entry?.submissionId && entry.fingerprint && entry.threadId));
    for (const entry of stored.submissions) {
      submissions.set(String(entry.submissionId), entry);
      if (entry.state === "pending") restored.add(entry);
    }
    removeExpired();
  }

  const snapshot = () => ({
    version: 1,
    submissions: [...submissions.values()].slice(-maxEntries),
  });

  const writer = createJsonWriter(stateFile, snapshot);
  const persist = async () => {
    clearTimeout(persistTimer);
    if (stateFile) await writer.persist();
  };

  const retryPersist = error => {
    console.warn("[submission-store] 回执保存失败，将重试", error.message);
    schedulePersist(3000);
  };
  const schedulePersist = (delay = 100) => {
    if (!stateFile) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => persist().catch(retryPersist), delay);
    persistTimer.unref?.();
  };

  const get = (submissionId, { includeDispatch = false } = {}) => {
    removeExpired();
    const entry = submissions.get(String(submissionId || ""));
    if (entry || !includeDispatch) return cloneJson(entry);
    return cloneJson([...submissions.values()].find(row => row.result?.body?.submissionId === submissionId));
  };

  const begin = (entry, { retryUnaccepted = false } = {}) => {
    const submissionId = String(entry?.submissionId || "");
    if (!submissionId) return null;
    const existing = submissions.get(submissionId);
    if (existing && !(retryUnaccepted && existing.state === "failed")) return cloneJson(existing);
    const createdAt = String(entry.createdAt || new Date().toISOString());
    const next = {
      submissionId,
      threadId: String(entry.threadId || ""),
      fingerprint: String(entry.fingerprint || ""),
      messageId: String(entry.messageId || optimisticMessageId(submissionId)),
      ...(entry.delivery && { delivery: entry.delivery }),
      createdAt,
      expiresAt: new Date((Date.parse(createdAt) || Date.now()) + ttlMs).toISOString(),
      state: "pending",
    };
    submissions.set(submissionId, next);
    while (submissions.size > maxEntries) submissions.delete(submissions.keys().next().value);
    schedulePersist();
    return cloneJson(next);
  };

  const reconcileInterrupted = (entry, turnId) => {
    if (!entry.delivery || entry.delivery.answerTurnId || entry.submissionId.startsWith("muse-")) return;
    if (entry.state === "pending") {
      // A native stop can race the acknowledgement. Keep candidates only on in-flight sends.
      const turns = entry.interruptedTurns ??= [];
      if (!turns.includes(turnId)) turns.push(turnId);
      schedulePersist();
      return;
    }
    const receipt = entry.result?.body;
    if (entry.state === "accepted" && receipt?.turnId === turnId
        && (!receipt.threadId || receipt.threadId === entry.threadId)
        && (receipt.status === "steered" || (receipt.recovered && entry.steerTurnId === turnId))) {
      onInterruptedSteer?.(entry, turnId);
    }
  };

  const interrupt = (threadId, turnId) => {
    if (!turnId) return;
    for (const entry of deliveryForThread(threadId)) reconcileInterrupted(entry, turnId);
  };

  const complete = (submissionId, result, dispatch) => {
    const current = submissions.get(String(submissionId || ""));
    if (!current) return null;
    const next = { ...current, state: "accepted", result, expiresAt: new Date(Date.now() + ttlMs).toISOString() };
    if (dispatch) {
      next.delivery = dispatch.delivery;
      next.createdAt = dispatch.createdAt;
      if (dispatch.steerTurnId) next.steerTurnId = dispatch.steerTurnId;
    }
    delete next.interruptedTurns;
    submissions.set(current.submissionId, next);
    const turnId = result?.body?.turnId;
    if (turnId && current.interruptedTurns?.includes(turnId))
      reconcileInterrupted(next, turnId);
    schedulePersist();
    return cloneJson(next);
  };

  const fail = (submissionId, error) => {
    const current = submissions.get(String(submissionId || ""));
    if (!current) return null;
    const next = { ...current, state: "failed", error: String(error?.message || error || "指令发送失败") };
    submissions.set(current.submissionId, next);
    schedulePersist();
    return cloneJson(next);
  };

  const deferSteer = (id, turnId) => {
    const entry = submissions.get(id);
    if (entry?.state !== "pending") return;
    entry.steerTurnId = turnId;
    schedulePersist();
  };

  // Reconcile persisted orphans or sends whose native receipt was interrupted.
  const recover = async (id, lookup) => {
    const entry = submissions.get(id);
    if (entry?.state !== "pending" || (!restored.has(entry) && !entry.steerTurnId)) return;
    const outcome = await lookup(entry);
    if (!outcome || submissions.get(id) !== entry) return;
    if (outcome.error) fail(id, outcome.error);
    else complete(id, outcome);
    await persist().catch(retryPersist);
  };

  const deliveryForThread = threadId => [...submissions.values()]
    .filter(entry => entry.threadId === threadId && entry.delivery && Date.parse(entry.expiresAt) > Date.now());
  const forgetInterrupted = (threadId, removed) => {
    for (const entry of deliveryForThread(threadId)) {
      if (!entry.interruptedTurns) continue;
      entry.interruptedTurns = entry.interruptedTurns.filter(turn => !removed.has(turn));
      schedulePersist();
    }
  };
  return { get, begin, complete, interrupt, forgetInterrupted, fail, deferSteer, recover, deliveryForThread, flush: persist, close: persist,
    save: () => persist().catch(retryPersist) };
};
