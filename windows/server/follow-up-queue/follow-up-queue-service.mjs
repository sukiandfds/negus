import { acceptedInputEvent, assertTurnReady, deliverInput } from "../conversations/conversation-input.mjs";
import { assertSameRequest } from "../http/request-fingerprint.mjs";
import { createFollowUpQueueStore } from "./follow-up-queue-store.mjs";
import { optimisticMessageId } from "../conversations/message-identity.mjs";
import { lookupSubmission, verifySteer } from "../conversations/submission-recovery.mjs";
import { canContinue } from "../execution/state.mjs";

export const createFollowUpQueueService = ({
  stateFile, latency, identifyLatencyThread = () => ({}),
  submissionStore, modelProviders,
  museMessages,
  execution,
  isCompacting = () => false,
  conversations,
  media,
  publishThreadEvent,
  sourceActorFor = () => null,
}) => {
  const store = createFollowUpQueueStore({ stateFile });
  const locks = new Map();
  const delivery = {execution, conversations, museMessages, publishThreadEvent, latency, submissionStore, modelProviders};
  const actorFor = item => sourceActorFor(item.threadId, item.submissionId)
    || (item.stableDispatchId ? sourceActorFor(item.threadId, item.stableDispatchId) : null);
  const publicItem = ({ fingerprint, resumeStopped, receipt, modelPolicy, steerTurnId, restartTurnId, ...item }) => ({ ...item,
    attachments: (item.attachments || []).map(attachment => ({ ...attachment })),
    ...(actorFor(item) || {}),
  });

  const list = threadId => store.list(threadId).filter(item => !item.receipt && !item.restartTurnId).map(publicItem);
  const broadcastQueue = (threadId, reason) => {
    publishThreadEvent(threadId, {
      type: "queue_changed",
      threadId,
      reason,
      items: list(threadId),
    });
  };

  const withThreadLock = (threadId, task) => {
    const previous = locks.get(threadId) || Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    locks.set(threadId, current);
    return current.finally(() => {
      if (locks.get(threadId) === current) locks.delete(threadId);
    });
  };

  const dispatchClaimed = async (threadId, item, status, items = [item]) => {
    const parts = items.map((entry, sequence) => ({
      submissionId: entry.submissionId.startsWith("muse-") ? entry.submissionId : entry.dispatchSubmissionId,
      queueSubmissionId: entry.submissionId, text: entry.text, attachments: entry.attachments,
      createdAt: item.sentAt, sequence, ...actorFor(entry),
    }));
    const submissionId = parts[0].submissionId;
    const batch = items.length > 1;
    if (batch) store.setBatch(threadId, submissionId, parts);
    const fail = error => {
      if (batch) store.setBatch(threadId, submissionId, null);
      const failed = items.map(entry => store.markFailed(threadId, entry.id, error));
      broadcastQueue(threadId, "failed");
      return failed[0];
    };
    try { await store.flush(); } catch { return fail("队列保存失败，未发送"); }
    broadcastQueue(threadId, "dispatching");
    let receipt;
    try {
      const attachments = [];
      for (const [index, entry] of items.entries()) {
        const files = media.resolveMany(entry.attachmentIds);
        if (files.length !== entry.attachmentIds.length) throw Error("排队中的附件已不可用");
        attachments.push(...files);
        latency?.queueDispatch(threadId, entry.submissionId, parts[index].submissionId);
      }
      status = execution.getStatus(threadId);
      if (isCompacting(threadId) || (batch && status.active)) {
        if (batch) store.setBatch(threadId, submissionId, null);
        for (const entry of items) store.update(threadId, entry.id,
          { state: "pending", sentAt: "", dispatchSubmissionId: "" }, { allowDispatching: true });
        await store.flush();
        broadcastQueue(threadId, "queued");
        return store.find(threadId, item.id);
      }
      if (!item.modelSettings?.continueCurrent) await conversations.assertQueuedModel?.(threadId, item.modelSettings);
      if (item.restartTurnId && !canContinue(execution.getStatus(threadId), item.restartTurnId)) {
        store.complete(threadId, item.id);
        await store.flush();
        broadcastQueue(threadId, "removed");
        return { ...item, state: "cancelled" };
      }
      receipt = await deliverInput(delivery, status, {
        threadId, submissionId, text: parts.map(part => part.text).join("\n\n"), attachments,
        parts, publicFiles: item.attachments,
        createdAt:item.sentAt, queueSubmissionId:item.submissionId, actor:actorFor(item),
        modelSettings:item.modelSettings, modelPolicy:item.modelPolicy || { queueSteer:true, allowRetired:true, requireContinue:true },
      });
    } catch (error) {
      if (error.uncertainSteer) {
        const pending = store.update(threadId,item.id,{steerTurnId:error.uncertainSteer.turnId},{allowDispatching:true});
        await store.flush().catch(() => {});
        return verifyQueuedSteer(pending);
      }
      return fail(error);
    }
    await settleParts(threadId, items, parts, receipt);
    return { ...item, state: "accepted" };
  };

  const settleParts = async (threadId, items, parts, receipt) => {
    // Persist every receipt together before removing any member of a batch.
    const receipts = parts.map(part => ({ ...receipt, body: { ...receipt.body, submissionId: part.submissionId,
      messageId: optimisticMessageId(part.submissionId) } }));
    if (items.length > 1) {
      for (const [index, entry] of items.entries()) {
        store.update(threadId, entry.id, { receipt: receipts[index] }, { allowDispatching: true });
        if (index) publishThreadEvent(threadId, acceptedInputEvent(threadId, parts[index].submissionId, receipt.body.turnId));
      }
      await store.flush().catch(() => {});
    }
    for (const [index, entry] of items.entries()) await finishDelivery(entry, receipts[index]);
  };

  // Only retry the receipt write. The native turn has already been accepted.
  const retries = new Set();
  let closed = false;
  const finishDelivery = async (item, receipt) => {
    const {threadId} = item;
    if (item.fingerprint && submissionStore) {
      submissionStore.begin({ ...item, createdAt: item.sentAt, delivery: {
        text: item.text, attachments: item.attachments, modelSettings: item.modelSettings,
      } });
      submissionStore.complete(item.submissionId, receipt);
      try {
        await submissionStore.flush();
      } catch (error) {
        console.warn("[queue] 消息已接收，回执待补写", error.message);
        if (!item.receipt) {
          item = store.update(threadId, item.id, {receipt}, {allowDispatching:true});
          broadcastQueue(threadId, "accepted");
        }
        await store.flush().catch(() => {});
        if (closed) return;
        const timer = setTimeout(() => {
          retries.delete(timer);
          void finishDelivery(item, receipt);
        }, 3000);
        retries.add(timer);
        timer.unref?.();
        return;
      }
    }
    store.complete(threadId, item.id);
    broadcastQueue(threadId, "completed");
    await store.flush().catch(() => {}); // The receipt remains authoritative if the queue write fails.
  };

  const verifyQueuedSteer = async item => {
    const { threadId, steerTurnId } = item;
    const submissionId = item.submissionId.startsWith("muse-") ? item.submissionId : item.dispatchSubmissionId;
    const outcome = await verifySteer({threadId,submissionId,steerTurnId,createdAt:item.sentAt},null,delivery).catch(() => null);
    if (!outcome) return item;
    if (outcome.error) {
      const failed = store.markFailed(threadId,item.id,outcome.error);
      broadcastQueue(threadId,"failed");
      return failed;
    }
    await finishDelivery(item,outcome);
    return {...item,state:"accepted"};
  };

  const isStopped = status => ["failed", "interrupted", "systemError"].includes(status.phase);
  const canDispatch = (item, stopped) => item.state === "pending" && !item.held
    && (!stopped || item.resumeStopped);

  const dispatchNext = (threadId, compacted = false) => withThreadLock(threadId, async () => {
    const status = execution.getStatus(threadId);
    if (isCompacting(threadId) || status.active || ["waitingOnApproval", "waitingOnUserInput"].includes(status.phase)) {
      return null;
    }
    const stopped = !compacted && isStopped(status);
    const ready = store.list(threadId).filter(item => canDispatch(item,
      stopped && !(status.phase === "failed" && item.modelSettings?.continueCurrent)));
    if (!ready.length) return null;
    // A turn has one model and one author. Never merge internal triggers or
    // delegated work into a user's input. Keep incompatible turns in queue order.
    const group = item => JSON.stringify([item.modelSettings?.model, item.modelSettings?.reasoningEffort,
      item.modelSettings?.continueCurrent, item.modelSettings?.initialOnly]);
    const first = ready[0];
    const separate = item => item.restartTurnId || item.submissionId.startsWith("muse-") || actorFor(item);
    const boundary = ready.findIndex(item => separate(item) || group(item) !== group(first));
    const selected = boundary < 0 ? ready : ready.slice(0, Math.max(1, boundary));
    const items = selected.map(item => store.claim(threadId, item.id));
    return dispatchClaimed(threadId, items[0], status, items);
  });

  const enqueue = async (input) => {
    const { threadId, modelSettings, held, explicit, fingerprint, submissionId } = input;
    // Persist a restart continuation first. Dispatch runs the same checks and retains any failure for retry.
    if (!input.restartTurnId) await conversations.assertSendAvailable?.(threadId, { modelSettings });
    const existing = store.findBySubmissionId(threadId, submissionId);
    if (fingerprint) {
      const prior = existing || submissionStore?.get(submissionId);
      if (prior?.fingerprint) assertSameRequest(prior, fingerprint);
      if (existing) return { ...publicItem(existing), replayed: true };
      if (prior?.state === "accepted") return null;
    }
    if (!input.restartTurnId && !modelSettings?.continueCurrent) await conversations.assertQueuedModel?.(threadId, modelSettings);
    if (input.restartTurnId && !canContinue(execution.getStatus(threadId), input.restartTurnId)) return null;
    const resumeStopped = explicit && !held && isStopped(execution.getStatus(threadId));
    const item = store.enqueue({ ...input, resumeStopped });
    try { await store.flush(); }
    catch (error) {
      if (!existing) store.remove(threadId, item.id);
      throw error;
    }
    latency?.queueEnter(threadId,item.submissionId,identifyLatencyThread(threadId),input.latencyBrowser,input.latencyReceivedAt);
    latency?.markOperation(threadId,item.submissionId,"queue_ack");
    broadcastQueue(threadId, "queued");
    const status = execution.getStatus(threadId);
    if (!status.active && !item.held) void dispatchNext(threadId);
    return publicItem(item);
  };
  const release = async (threadId, itemId) => {
    const item = store.release(threadId, itemId);
    if (!item) throw Object.assign(Error('排队指令不存在'), { statusCode: 404 });
    try { await store.flush(); }
    catch (error) { store.update(threadId, itemId, { held: true }); throw error; }
    if (!execution.getStatus(threadId).active) void dispatchNext(threadId);
    return publicItem(item);
  };

  const edit = async (threadId, itemId, text) => withThreadLock(threadId, async () => {
    const item = store.find(threadId, itemId);
    if (!item) throw Object.assign(new Error("排队指令不存在"), { statusCode: 404 });
    if (item.state === "dispatching") throw Object.assign(new Error("该指令正在发送，暂时不能编辑"), { statusCode: 409 });
    const updated = store.update(threadId, itemId, { text: String(text || "").trim(), error: "" });
    if (!updated?.text && !updated?.attachmentIds?.length) throw Object.assign(new Error("指令内容不能为空"), { statusCode: 400 });
    broadcastQueue(threadId, "edited");
    return publicItem(updated);
  });

  const remove = async (threadId, itemId) => withThreadLock(threadId, async () => {
    const removed = store.remove(threadId, itemId);
    if (!removed) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    if (submissionStore?.get(removed.submissionId)?.state === "pending")
      submissionStore.fail(removed.submissionId, "排队指令已取消");
    broadcastQueue(threadId, "removed");
    return publicItem(removed);
  });

  const move = async (threadId, itemId, direction) => withThreadLock(threadId, async () => {
    if (!["up", "down"].includes(direction)) throw Object.assign(new Error("排序方向无效"), { statusCode: 400 });
    const moved = store.move(threadId, itemId, direction);
    if (!moved) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    broadcastQueue(threadId, "moved");
    return publicItem(moved);
  });

  const retry = async (threadId, itemId) => withThreadLock(threadId, async () => {
    const item = store.find(threadId, itemId);
    if (!item) throw Object.assign(new Error("排队指令不存在"), { statusCode: 404 });
    if (item.state !== "failed") throw Object.assign(new Error("当前指令不需要重试"), { statusCode: 409 });
    const pending = store.retry(threadId, itemId);
    try { await store.flush(); }
    catch (error) { store.update(threadId, itemId, item); throw error; }
    broadcastQueue(threadId, "retrying");
    if (!execution.getStatus(threadId).active) void dispatchNext(threadId);
    return publicItem(pending);
  });

  const sendNow = async (threadId, itemId, options) => withThreadLock(threadId, async () => {
    const status = execution.getStatus(threadId);
    const waiting = store.find(threadId,itemId);
    if (waiting && (isCompacting(threadId) || (status.active && waiting.modelSettings?.continueCurrent))) {
      if (waiting.held && options?.releaseHeld) return release(threadId,itemId);
      return publicItem(waiting);
    }
    assertTurnReady(status);
    const item = store.claim(threadId, itemId, options);
    if (!item) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    return publicItem(await dispatchClaimed(threadId, item, status));
  });

  const handleTurnTerminal = ({ threadId, status, compacted = false }) => {
    if (!["completed", "idle", "failed", "interrupted", "systemError"].includes(status)) return;
    if (execution.getStatus(threadId).active) return;
    if (store.list(threadId).some(item=>item.steerTurnId && !item.receipt)) {
      void withThreadLock(threadId,async () => {
        for (const item of store.list(threadId)) if (item.steerTurnId && !item.receipt) await verifyQueuedSteer(item);
      }).then(()=>dispatchNext(threadId, compacted)).catch(error=>console.warn("[queue] 回执核对失败",error.message));
    } else void dispatchNext(threadId, compacted);
  };

  const start = async () => {
    for (const threadId of store.threadIds()) {
      // A restart can land between native acceptance and writing the receipts.
      // Resolve the single native submission before exposing retries for its parts.
      const claimed = new Map(store.list(threadId).map(item => [item.dispatchSubmissionId, item]));
      for (const [submissionId, first] of claimed) {
        const parts = store.batchFor(threadId, submissionId);
        if (!parts || first.receipt || first.state !== "failed") continue;
        const members = parts.map(part => claimed.get(part.submissionId));
        if (members.some(item => !item || item.receipt)) continue;
        const receipt = await lookupSubmission({ threadId, submissionId, createdAt: first.sentAt },
          null, delivery).catch(() => null);
        if (receipt?.body) await settleParts(threadId, members, parts, receipt);
        else if (receipt?.error) store.setBatch(threadId, submissionId, null);
      }
      for (const item of store.list(threadId)) {
        const receipt = item.fingerprint && submissionStore?.get(item.submissionId);
        if (item.receipt) await finishDelivery(item, item.receipt);
        else if (item.steerTurnId) await verifyQueuedSteer(item);
        else if (receipt?.state === "accepted" && receipt.fingerprint === item.fingerprint) store.complete(threadId, item.id);
      }
      const status = execution.getStatus(threadId);
      if (!status.active && ["idle", "completed","failed","interrupted","systemError"].includes(status.phase)) void dispatchNext(threadId);
    }
  };

  return {
    hasPendingWork: () => locks.size > 0 || store.threadIds().some(id => {
      const stopped = isStopped(execution.getStatus(id));
      return store.list(id).some(item => (item.state === "dispatching" && !item.receipt) || canDispatch(item, stopped));
    }),
    list,
    hasBatches: store.hasBatches,
    expandMessages: store.expandMessages,
    findSubmission: (threadId, id) => {
      const item = store.findBySubmissionId(threadId,id);
      return item?.receipt ? null : item;
    },
    enqueue,
    isCompacting,
    release,
    edit,
    remove,
    move,
    retry,
    sendNow,
    withThreadLock,
    handleTurnTerminal,
    start,
    close() {
      closed = true;
      retries.forEach(clearTimeout);
      return store.close();
    },
  };
};
