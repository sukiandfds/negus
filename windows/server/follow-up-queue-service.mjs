import { assertTurnReady, publishSubmitted, submitThreadInput } from "./conversation-input.mjs";
import { createFollowUpQueueStore } from "./follow-up-queue-store.mjs";

export const createFollowUpQueueService = ({
  stateFile,
  execution,
  isCompacting = () => false,
  conversations,
  media,
  publishThreadEvent,
  sourceActorFor = () => null,
}) => {
  const store = createFollowUpQueueStore({ stateFile });
  const locks = new Map();
  const actorFor = item => sourceActorFor(item.threadId, item.submissionId)
    || (item.stableDispatchId ? sourceActorFor(item.threadId, item.stableDispatchId) : null);
  const publicItem = (item) => ({ ...item,
    attachments: (item.attachments || []).map(attachment => ({ ...attachment })),
    ...(actorFor(item) || {}),
  });

  const broadcastQueue = (threadId, reason) => {
    publishThreadEvent(threadId, {
      type: "queue_changed",
      threadId,
      reason,
      items: store.list(threadId).map(publicItem),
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

  const dispatchClaimed = async (threadId, item, status) => {
    // Persist the claim before sending: a crash must not replay a delivered forward.
    try { await store.flush(); } catch (error) {
      const failed = store.markFailed(threadId, item.id, "队列保存失败，未发送");
      broadcastQueue(threadId, "failed"); return failed;
    }
    broadcastQueue(threadId, "dispatching");
    const attachments = media.resolveMany(item.attachmentIds);
    if (attachments.length !== item.attachmentIds.length) {
      const failed = store.markFailed(threadId, item.id, "排队中的附件已不可用");
      broadcastQueue(threadId, "failed");
      return failed;
    }
    const submissionId = item.dispatchSubmissionId || item.submissionId;
    const sentAt = item.sentAt || new Date().toISOString();
    publishSubmitted(publishThreadEvent, { threadId, submissionId, text: item.text, attachments: item.attachments,
      createdAt: sentAt, queueSubmissionId: item.submissionId, ...(actorFor(item) || {}) });
    try {
      if (!status.active && item.modelSettings?.model) {
        const settings = item.modelSettings;
        const result = await conversations.updateModel(threadId, settings.model, {
          allowProviderSwitch: true, reasoningEffort: settings.reasoningEffort, allowRetired: true,
        });
        if (result?.threadId && result.threadId !== threadId) throw new Error("排队任务的会话发生变化，消息未发送");
        if (settings.reasoningEffort && result?.reasoningEffort !== settings.reasoningEffort) {
          await conversations.updateReasoningEffort(threadId, settings.reasoningEffort);
        }
      }
      await submitThreadInput(conversations, status, threadId, item.text, attachments, submissionId);
      store.complete(threadId, item.id);
      await store.flush();
      broadcastQueue(threadId, "completed");
      return item;
    } catch (error) {
      const failed = store.markFailed(threadId, item.id, error);
      broadcastQueue(threadId, "failed");
      return failed;
    }
  };

  const isStopped = status => ["failed", "interrupted", "systemError"].includes(status.phase);
  const canDispatch = (item, stopped) => item.state === "pending" && !item.held
    && (!stopped || actorFor(item)?.authorId === "external:muse");

  const dispatchNext = (threadId) => withThreadLock(threadId, async () => {
    const status = execution.getStatus(threadId);
    if (isCompacting(threadId) || status.active || ["waitingOnApproval", "waitingOnUserInput"].includes(status.phase)) {
      return null;
    }
    // An explicit Muse submission starts a new turn after a stopped run.
    // Leave ordinary pending items and failed delivery attempts untouched.
    const stopped = isStopped(status);
    const next = stopped && store.list(threadId).find(item => canDispatch(item, stopped));
    const item = stopped ? next && store.claim(threadId,next.id) : store.claimNext(threadId);
    if (!item) return null;
    return dispatchClaimed(threadId, item, status);
  });

  const enqueue = async ({ threadId, text, attachmentIds = [], attachments = [], submissionId = "", modelSettings, stableDispatchId = "", held = false }) => {
    await conversations.assertSendAvailable?.(threadId, { modelSettings });
    const item = store.enqueue({ threadId, text, attachmentIds, attachments, submissionId, modelSettings, stableDispatchId, held });
    await store.flush();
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
    const pending = store.markPending(threadId, itemId);
    broadcastQueue(threadId, "retrying");
    if (!execution.getStatus(threadId).active) void dispatchNext(threadId);
    return publicItem(pending);
  });

  const sendNow = async (threadId, itemId) => withThreadLock(threadId, async () => {
    const status = execution.getStatus(threadId);
    const waiting = isCompacting(threadId) && store.find(threadId, itemId);
    if (waiting) return publicItem(waiting);
    assertTurnReady(status);
    const item = store.claim(threadId, itemId);
    if (!item) throw Object.assign(new Error("该指令不存在或正在发送"), { statusCode: 409 });
    return publicItem(await dispatchClaimed(threadId, item, status));
  });

  const handleTurnTerminal = ({ threadId, status }) => {
    if (!["completed", "idle", "failed", "interrupted", "systemError"].includes(status)) return;
    if (!execution.getStatus(threadId).active) void dispatchNext(threadId);
  };

  const start = async () => {
    for (const threadId of store.threadIds()) {
      const status = execution.getStatus(threadId);
      if (!status.active && ["idle", "completed","failed","interrupted","systemError"].includes(status.phase)) void dispatchNext(threadId);
    }
  };

  return {
    hasPendingWork: () => locks.size > 0 || store.threadIds().some(id => {
      const stopped = isStopped(execution.getStatus(id));
      return store.list(id).some(item => item.state === "dispatching" || canDispatch(item, stopped));
    }),
    list: (threadId) => store.list(threadId).map(publicItem),
    enqueue,
    release,
    edit,
    remove,
    move,
    retry,
    sendNow,
    withThreadLock,
    handleTurnTerminal,
    start,
    close: store.close,
  };
};
