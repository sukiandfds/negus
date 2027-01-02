import { systemSender } from '../execution/message-sender.mjs';
import { submitGoal } from "../goals/submit-goal.mjs";
import { acceptedInputEvent, assertTurnReady, deliverInput } from "../conversations/conversation-input.mjs";
import { assertSameRequest } from "../http/request-fingerprint.mjs";
import { createFollowUpQueueStore } from "./follow-up-queue-store.mjs";
import { optimisticMessageId } from "../conversations/message-identity.mjs";
import { lookupSubmission, verifySteer } from "../conversations/submission-recovery.mjs";
import { canContinue } from "../execution/state.mjs";

export const createFollowUpQueueService = ({
  stateFile, latency, topicRecords, identifyLatencyThread = () => ({}),
  submissionStore, modelProviders,
  museMessages,
  execution,
  compactionTraceFor,
  isCompacting = () => false,
  conversations,
  media,
  publishThreadEvent,
  sourceActorFor = () => null,
}) => {
  const store = createFollowUpQueueStore({ stateFile });
  const locks = new Map();
  const compactWaits = new Map();
  const delivery = {topicRecords, execution, conversations, museMessages, publishThreadEvent, latency, submissionStore, modelProviders};
  const actorFor = item => sourceActorFor(item.threadId, item.submissionId)
    || (item.stableDispatchId ? sourceActorFor(item.threadId, item.stableDispatchId) : null);
  const publicItem = ({ messageSender, goalRequest, fingerprint, resumeStopped, receipt, modelPolicy, steerTurnId, restartTurnId, ...item }) => ({ ...item,
    attachments: (item.attachments || []).map(attachment => ({ ...attachment })),
    ...(goalRequest?.author || actorFor(item) || {}),
  });

  const list = threadId => store.list(threadId).filter(item => !item.receipt && !item.restartTurnId).map(publicItem);
  // Wait for queue transitions, not a delivery deadline. Periodically recheck
  // source cancellation, which does not necessarily change the queue.
  const queueWaiters = new Map();
  function waitForChange(threadId) {
    if (closed) return Promise.resolve();
    return new Promise(resolve => {
      const listeners = queueWaiters.get(threadId) || new Set();
      queueWaiters.set(threadId, listeners);
      const wake = () => {
        clearTimeout(timer);
        listeners.delete(wake);
        if (!listeners.size) queueWaiters.delete(threadId);
        resolve();
      };
      const timer = setTimeout(wake, 5000);
      listeners.add(wake);
    });
  }
  const broadcastQueue = (threadId, reason) => {
    queueWaiters.get(threadId)?.forEach(wake => wake());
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
      if (isCompacting(threadId) || ((batch || item.goalRequest) && status.active)) {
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
      if (item.goalRequest) {
        const target = conversations.goalTarget(threadId);
        if (item.goalRequest.createOnly && item.goalRequest.hasObjective) {
          const {goal} = await target.source.getGoal(threadId);
          if (goal && goal.status !== "complete") return fail("已有目标，请重新确认替换");
        }
        await submitGoal({ ...target, execution, publishThreadEvent }, {
          ...item, queueSubmissionId: item.submissionId,
        }, attachments);
        cancelGoalContinuation(threadId);
        await finishDelivery(item);
        return { ...item, state: "accepted" };
      }
      for (const entry of items) compactWaits.get(entry.id)?.mark('queue_dispatch',{id:entry.id});
      const actor = actorFor(item);
      const legacy = !item.submissionId.startsWith('muse-') && !item.messageSender &&
        (actor || /^(result|progress|handoff):/.test(item.stableDispatchId || ''));
      receipt = await deliverInput(delivery, status, {
        threadId, submissionId, text: parts.map(part => part.text).join("\n\n"), attachments,
        messageSender:item.restartTurnId ? systemSender('restart') : item.messageSender ||
          (legacy ? {kind:'unknown', source:'legacy', id:actor?.authorId, name:actor?.authorName} : undefined),
        parts, publicFiles: item.attachments,
        createdAt:item.sentAt, queueSubmissionId:item.submissionId, actor,
        modelSettings:item.modelSettings, modelPolicy:item.modelPolicy || { queueSteer:true, allowRetired:true, requireContinue:true },
      });
    } catch (error) {
      if (error.uncertainSteer) {
        const pending = store.update(threadId,item.id,{steerTurnId:error.uncertainSteer.turnId},{allowDispatching:true});
        await store.flush().catch(() => {});
        return verifyQueuedSteer(pending);
      }
      return fail(item.goalRequest ? "目标设置失败，请检查目标与模型配置后重试" : error);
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

  const beginDelivery = item => {
    const delivery = { text: item.text, attachments: item.attachments, modelSettings: item.modelSettings };
    submissionStore.begin({ ...item, createdAt: item.sentAt, delivery });
    return { delivery, createdAt: item.sentAt, steerTurnId: item.steerTurnId };
  };

  // Only retry the receipt write. The native turn has already been accepted.
  const retries = new Set();
  let closed = false;
  const finishDelivery = async (item, receipt) => {
    const {threadId} = item;
    if (item.fingerprint && submissionStore) {
      submissionStore.complete(item.submissionId, receipt, beginDelivery(item));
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
    compactWaits.get(item.id)?.mark('queue_removed',{id:item.id});
    compactWaits.delete(item.id);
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

  // Only our own temporary pause can be undone. User pause/stop/clear
  // invalidates it even when the native status is already paused.
  const deferredGoals = new Map();
  const cancelGoalContinuation = (threadId, userStop = false) => {
    let cancelled = deferredGoals.delete(threadId);
    if (userStop) {
      for (const item of store.list(threadId)) {
        if (item.state !== "pending" || !item.goalRequest || item.goalRequest.hasObjective) continue;
        store.markFailed(threadId, item.id, "目标已暂停或清除，恢复前请先确认当前目标");
        broadcastQueue(threadId, "failed");
        cancelled = true;
      }
    }
    return cancelled;
  };
  const deferGoal = async threadId => {
    if (!execution.hasActiveGoal?.(threadId) || deferredGoals.has(threadId)) return;
    const { source } = conversations.goalTarget(threadId);
    const marker = {};
    deferredGoals.set(threadId, marker);
    try {
      const { goal } = await source.getGoal(threadId);
      if (goal?.status !== "active" || deferredGoals.get(threadId) !== marker) return;
      const result = await source.setGoal(threadId, {status:"paused"});
      if (result.goal?.status === "paused") marker.paused = result.goal;
    } finally {
      if (!marker.paused && deferredGoals.get(threadId) === marker) deferredGoals.delete(threadId);
    }
  };
  const resumeGoal = async threadId => {
    const marker = deferredGoals.get(threadId);
    if (!marker?.paused) return null;
    const { source } = conversations.goalTarget(threadId);
    const { goal } = await source.getGoal(threadId);
    if (deferredGoals.get(threadId) !== marker) return null;
    deferredGoals.delete(threadId);
    // SQLite exposes milliseconds, while native goal replies use seconds.
    if (goal?.status === "paused" && goal.objective === marker.paused.objective
      && Math.floor(goal.createdAt) === Math.floor(marker.paused.createdAt)
      && Math.floor(goal.updatedAt) === Math.floor(marker.paused.updatedAt)
      && !execution.getStatus(threadId).active) await source.setGoal(threadId, {status:"active"});
    return null;
  };
  const dispatchNext = (threadId, compacted = false) => withThreadLock(threadId, async () => {
    const status = execution.getStatus(threadId);
    if (isCompacting(threadId) || status.active || ["waitingOnApproval", "waitingOnUserInput"].includes(status.phase)) {
      return null;
    }
    const stopped = !compacted && isStopped(status);
    const ready = store.list(threadId).filter(item => canDispatch(item,
      stopped && !(status.phase === "failed" && item.modelSettings?.continueCurrent)));
    if (!ready.length) {
      if (stopped) return null;
      return resumeGoal(threadId).catch(error => console.warn("[queue] 目标续跑失败",error.message));
    }
    if (deferredGoals.has(threadId) || compacted || ready.some(item => item.goalRequest?.afterCompaction)) {
      ready.sort((a,b) => Number(Boolean(a.goalRequest)) - Number(Boolean(b.goalRequest)));
    }
    // A turn has one model and one author. Never merge internal triggers or
    // delegated work into a user's input. Keep incompatible turns in queue order.
    const group = item => JSON.stringify([item.modelSettings?.model, item.modelSettings?.reasoningEffort,
      item.modelSettings?.continueCurrent, item.modelSettings?.initialOnly]);
    const first = ready[0];
    const separate = item => item.messageSender || /^(result|progress|handoff):/.test(item.stableDispatchId || "") || item.goalRequest || item.restartTurnId || item.submissionId.startsWith("muse-") || actorFor(item);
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
    const goalRequest = input.goalRequest && { ...input.goalRequest, afterCompaction: isCompacting(threadId) };
    const item = store.enqueue({ ...input, goalRequest, resumeStopped });
    const trace = compactionTraceFor?.(threadId);
    if (trace) {
      if (compactWaits.size >= 4096) compactWaits.delete(compactWaits.keys().next().value);
      compactWaits.set(item.id,trace);
      trace.mark(held ? 'held' : 'queued',{id:item.id});
    }
    try { await store.flush(); }
    catch (error) {
      compactWaits.delete(item.id);
      if (!existing) store.remove(threadId, item.id);
      throw error;
    }
    latency?.queueEnter(threadId,item.submissionId,identifyLatencyThread(threadId),input.latencyBrowser,input.latencyReceivedAt);
    latency?.markOperation(threadId,item.submissionId,"queue_ack");
    broadcastQueue(threadId, "queued");
    if (!held && isCompacting(threadId)) {
      await deferGoal(threadId).catch(error => console.warn("[queue] 目标暂停失败",error.message));
    }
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
    if (item.goalRequest && !/^\/goal(?:\s|$)/iu.test(text.trim()))
      throw Object.assign(Error("编辑目标请保留 /goal，改发普通消息请先撤回"), {statusCode:409});
    const nextText = String(text || "").trim();
    const changes = { text: nextText, error: "" };
    if (item.goalRequest) {
      const hasObjective = Boolean(nextText.slice(5).trim() || item.attachmentIds.length);
      if (hasObjective !== item.goalRequest.hasObjective)
        throw Object.assign(Error("请保留原目标操作，切换操作请先撤回"), {statusCode:409});
    }
    const updated = store.update(threadId, itemId, changes);
    if (!updated?.text && !updated?.attachmentIds?.length) throw Object.assign(new Error("指令内容不能为空"), { statusCode: 400 });
    broadcastQueue(threadId, "edited");
    return publicItem(updated);
  });

  const remove = async (threadId, itemId) => withThreadLock(threadId, async () => {
    const removed = store.remove(threadId, itemId);
    if (!removed) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    compactWaits.get(itemId)?.mark('queue_cancelled',{id:itemId});
    compactWaits.delete(itemId);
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
    if (waiting && (isCompacting(threadId) || (status.active && (waiting.goalRequest || waiting.modelSettings?.continueCurrent)))) {
      if (waiting.held && options?.releaseHeld) return release(threadId,itemId);
      return publicItem(waiting);
    }
    assertTurnReady(status);
    const item = store.claim(threadId, itemId, options);
    if (!item) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    return publicItem(await dispatchClaimed(threadId, item, status));
  });

  const handleTurnTerminal = ({ threadId, turnId, status, compacted = false }) => {
    if (status === "interrupted" && turnId && submissionStore) {
      // A queue dispatch normally enters the receipt store only at settlement.
      for (const item of store.list(threadId)) {
        if (item.state === "dispatching" && item.fingerprint && !item.receipt && !item.goalRequest)
          beginDelivery(item);
      }
      submissionStore.interrupt(threadId, turnId);
    }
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
    cancelGoalContinuation,
    beforeCompaction: threadId => store.list(threadId).some(item => canDispatch(item,false)) ? deferGoal(threadId) : undefined,
    isCompacting,
    release,
    edit,
    remove,
    move,
    retry,
    sendNow,
    withThreadLock, waitForChange,
    handleTurnTerminal,
    start,
    close() {
      closed = true;
      for (const listeners of queueWaiters.values()) listeners.forEach(wake => wake());
      retries.forEach(clearTimeout);
      return store.close();
    },
  };
};
