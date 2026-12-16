import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { writeJsonFileAtomic } from "../persistence/json-file.mjs";

const maxItemsPerThread = 50;
const queueStates = new Set(["pending", "dispatching", "failed"]);
const dispatchSubmissionId = () => `msg-${Date.now().toString(36)}-${randomUUID()}`;

const normalizeItem = (threadId, item, index = 0) => {
  const state = queueStates.has(item?.state) ? item.state : "pending";
  const dispatching = state === "dispatching";
  return {
    id: String(item?.id || `queued-${randomUUID()}`),
    threadId,
    submissionId: String(item?.submissionId || randomUUID()),
    ...(item?.stableDispatchId ? { stableDispatchId: String(item.stableDispatchId) } : {}),
    ...(item?.restartTurnId ? { restartTurnId: item.restartTurnId } : {}),
    ...(item?.resumeStopped && state === "pending" ? { resumeStopped: true } : {}),
    ...(item?.fingerprint ? { fingerprint: item.fingerprint } : {}),
    ...(item?.held ? { held: true } : {}),
    text: String(item?.text || "").trim(),
    ...(item?.modelPolicy && { modelPolicy: item.modelPolicy }),
    ...(item?.modelSettings?.model ? { modelSettings: { model: String(item.modelSettings.model), reasoningEffort: String(item.modelSettings.reasoningEffort || ""), ...(item.modelSettings.continueCurrent === true && { continueCurrent: true }), ...(item.modelSettings.initialOnly === true && { initialOnly: true }) } } : {}),
    attachmentIds: [...new Set(Array.isArray(item?.attachmentIds) ? item.attachmentIds.map(String) : [])].slice(0, 6),
    attachments: Array.isArray(item?.attachments) ? item.attachments : [],
    ...(item?.receipt ? { receipt: item.receipt } : {}),
    ...(item?.steerTurnId && dispatching ? { steerTurnId: item.steerTurnId } : {}),
    state: item?.receipt || (dispatching && item?.steerTurnId) ? "dispatching" : dispatching ? "failed" : state,
    error: dispatching && !item?.receipt && !item?.steerTurnId ? "服务重启后未自动重发，请点击重试" : String(item?.error || ""),
    createdAt: String(item?.createdAt || new Date().toISOString()),
    sentAt: String(item?.sentAt || ""),
    dispatchSubmissionId: String(item?.dispatchSubmissionId || ""),
    updatedAt: String(item?.updatedAt || item?.createdAt || new Date().toISOString()),
    position: index,
  };
};

export const createFollowUpQueueStore = ({ stateFile = "" } = {}) => {
  const queues = new Map();
  let persistTimer;
  let persistChain = Promise.resolve();

  try {
    if (stateFile && fs.existsSync(stateFile)) {
      const stored = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      const entries = Array.isArray(stored?.queues)
        ? stored.queues
        : Object.entries(stored?.queues || {});
      for (const entry of entries) {
        const threadId = Array.isArray(entry) ? String(entry[0] || "") : String(entry?.threadId || "");
        const items = Array.isArray(entry) ? entry[1] : entry?.items;
        if (!threadId || !Array.isArray(items)) continue;
        queues.set(threadId, items.slice(0, maxItemsPerThread).map((item, index) => normalizeItem(threadId, item, index)));
      }
    }
  } catch {
    // A malformed queue snapshot should not prevent the project service from starting.
  }

  const snapshot = () => ({
    version: 1,
    queues: [...queues.entries()].map(([threadId, items]) => ({ threadId, items })),
  });

  const persist = () => {
    clearTimeout(persistTimer);
    if (!stateFile) return Promise.resolve();
    persistChain = persistChain.catch(() => {}).then(async () => {
      await writeJsonFileAtomic(stateFile, snapshot());
    }).catch((error) => { console.warn(`[follow-up-queue] state persistence failed: ${error.message}`); throw error; });
    return persistChain;
  };

  const schedulePersist = () => {
    if (!stateFile) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => void persist().catch(() => {}), 100);
    persistTimer.unref?.();
  };

  const itemsFor = (threadId) => queues.get(threadId) || [];
  const reindex = (items) => items.forEach((item, index) => { item.position = index; });
  const writeItems = (threadId, items) => {
    if (items.length) queues.set(threadId, items);
    else queues.delete(threadId);
    reindex(items);
    schedulePersist();
  };

  const list = (threadId) => itemsFor(threadId).map((item) => ({ ...item, attachments: item.attachments.map((attachment) => ({ ...attachment })) }));
  const find = (threadId, itemId) => itemsFor(threadId).find((item) => item.id === itemId) || null;
  const findBySubmissionId = (threadId, submissionId) => itemsFor(threadId).find((item) => item.submissionId === submissionId) || null;

  const enqueue = ({ threadId, text, attachmentIds = [], attachments = [], submissionId = "", modelSettings, modelPolicy, stableDispatchId = "", held = false, resumeStopped, fingerprint, restartTurnId }) => {
    const existing = submissionId ? findBySubmissionId(threadId, submissionId) : null;
    if (existing) return { ...existing };
    if (itemsFor(threadId).length >= maxItemsPerThread) throw Object.assign(new Error("排队消息已满，请先处理已有消息"), { statusCode: 409 });
    const now = new Date().toISOString();
    const item = normalizeItem(threadId, {
      id: `queued-${randomUUID()}`,
      submissionId: submissionId || randomUUID(),
      stableDispatchId,
      held, resumeStopped, fingerprint, restartTurnId,
      text,
      attachmentIds,
      attachments,
      modelSettings, modelPolicy,
      state: "pending",
      createdAt: now,
      updatedAt: now,
    });
    const items = [...itemsFor(threadId), item].slice(-maxItemsPerThread);
    writeItems(threadId, items);
    return { ...item };
  };

  const update = (threadId, itemId, changes = {}, { allowDispatching = false } = {}) => {
    const items = itemsFor(threadId);
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0) return null;
    if (items[index].state === "dispatching" && !allowDispatching) return null;
    const next = normalizeItem(threadId, {
      ...items[index],
      ...changes,
      id: items[index].id,
      submissionId: items[index].submissionId,
      state: changes.state || items[index].state,
      updatedAt: new Date().toISOString(),
    }, index);
    const nextItems = [...items];
    nextItems[index] = next;
    writeItems(threadId, nextItems);
    return { ...next };
  };

  const remove = (threadId, itemId, { allowDispatching = false } = {}) => {
    const items = itemsFor(threadId);
    const item = items.find((value) => value.id === itemId);
    if (!item || (item.state === "dispatching" && !allowDispatching)) return null;
    writeItems(threadId, items.filter((value) => value.id !== itemId));
    return { ...item };
  };

  const move = (threadId, itemId, direction) => {
    const items = [...itemsFor(threadId)];
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0 || items[index].state === "dispatching") return null;
    const nextIndex = direction === "up" ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= items.length) return { ...items[index] };
    if (items[nextIndex].state === "dispatching") return { ...items[index] };
    [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
    items[index].updatedAt = new Date().toISOString();
    items[nextIndex].updatedAt = items[index].updatedAt;
    writeItems(threadId, items);
    return { ...items[nextIndex] };
  };

  // A held task follow-up stays reserved until its ledger entry has been saved.
  const claim = (threadId, itemId, { releaseHeld = false } = {}) => {
    const items = itemsFor(threadId);
    const index = items.findIndex(item => item.id === itemId && item.state !== "dispatching" && (!item.held || releaseHeld));
    if (index < 0) return null;
    const now = new Date().toISOString();
    const item = {
      ...items[index],
      state: "dispatching",
      error: "",
      sentAt: now,
      dispatchSubmissionId: items[index].stableDispatchId || dispatchSubmissionId(),
      updatedAt: now,
    };
    delete item.held;
    delete item.resumeStopped;
    const nextItems = [...items];
    nextItems[index] = item;
    writeItems(threadId, nextItems);
    return { ...item };
  };

  const markFailed = (threadId, itemId, error) => update(threadId, itemId, {
    state: "failed",
    error: String(error?.message || error || "指令发送失败"),
  }, { allowDispatching: true });

  const retry = (threadId, itemId) => update(threadId, itemId, {
    state: "pending",
    resumeStopped: true,
    error: "",
    sentAt: "",
    dispatchSubmissionId: "",
  });
  const release = (threadId, itemId) => update(threadId, itemId, { held: false });

  const complete = (threadId, itemId) => remove(threadId, itemId, { allowDispatching: true });

  const threadIds = () => [...queues.keys()];

  const close = async () => {
    clearTimeout(persistTimer);
    await persist();
  };

  return {
    flush: persist,
    list,
    find,
    findBySubmissionId,
    enqueue,
    update,
    remove,
    move,
    claim,
    markFailed,
    retry,
    release,
    complete,
    threadIds,
    close,
  };
};
