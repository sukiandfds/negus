import { optimisticMessageId } from "./message-identity.mjs";
import fs from "node:fs";
import { cloneJson, createJsonWriter } from "../persistence/json-file.mjs";

const maxEntries = 500;
const defaultTtlMs = 24 * 60 * 60 * 1000;

export const createSubmissionStore = ({ stateFile = "", ttlMs = defaultTtlMs } = {}) => {
  const submissions = new Map();
  const restored = new WeakSet();
  let persistTimer;

  const removeExpired = () => {
    const now = Date.now();
    for (const [submissionId, entry] of submissions) {
      if (Date.parse(entry.expiresAt || "") <= now) submissions.delete(submissionId);
    }
  };

  try {
    if (stateFile && fs.existsSync(stateFile)) {
      const stored = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      const entries = Array.isArray(stored?.submissions) ? stored.submissions : [];
      for (const entry of entries) {
        if (!entry?.submissionId || !entry?.fingerprint || !entry?.threadId) continue;
        submissions.set(String(entry.submissionId), entry);
        if (entry.state === "pending") restored.add(entry);
      }
      removeExpired();
    }
  } catch {
    // A malformed submission snapshot must not prevent the project service from starting.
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

  const complete = (submissionId, result) => {
    const current = submissions.get(String(submissionId || ""));
    if (!current) return null;
    const next = { ...current, state: "accepted", result, expiresAt: new Date(Date.now() + ttlMs).toISOString() };
    submissions.set(current.submissionId, next);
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
  return { get, begin, complete, fail, deferSteer, recover, deliveryForThread, flush: persist, close: persist,
    save: () => persist().catch(retryPersist) };
};
