import { assertSameRequest } from "../../http/request-fingerprint.mjs";
import { submissionIdFor, deliverInput } from "../conversation-input.mjs";
import { optimisticMessageId } from "../message-identity.mjs";
import { lookupSubmission } from "../submission-recovery.mjs";
import { resolveIncoming } from "../../media/cos-attachments.mjs";
import { randomUUID } from "node:crypto";
import { readJson, sendJson } from "../../http/request-utils.mjs";

export const createConversationMessageRoutes = (context) => {
  const { museMessages, conversations, execution, followUpQueue, media, submissionStore,
    employeeRuntime, agentTasks, authorizeAgentThread, isEmployeeDirectBinding, sessionSource, publicAttachment } = context;
  const inFlightSubmissions = new Map();
  const recover = (id, binding) => submissionStore.recover(id, entry => lookupSubmission(entry, binding, context));

  const resolveStoredSubmission = (entry) => {
    if (entry.state === "accepted" && entry.result) return entry.result;
    if (entry.state === "failed") return { body: { error: entry.error || "指令发送失败", submissionId: entry.submissionId }, statusCode: 409 };
    return { body: { threadId: entry.threadId, submissionId: entry.submissionId, status: "pending" }, statusCode: 202 };
  };

  return async (request, response, url) => {
  if (url.pathname === "/api/session/message" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const text = String(body.text || "").trim();
    const attachments = await resolveIncoming(media, body.attachmentIds);
    if (!threadId || (!text && !attachments.length)) {
      sendJson(response, { error: "threadId and message content are required" }, 400);
      return true;
    }
    if (text.length > 32000) {
      sendJson(response, { error: "message is too long" }, 413);
      return true;
    }
    const conversationId = String(body.conversationId || "").trim();
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const employeeDirect = isEmployeeDirectBinding(binding);
    const submissionId = submissionIdFor(body.submissionId, threadId, request.externalActor, museMessages) || randomUUID();
    const messageId = optimisticMessageId(submissionId);
    const createdAt = new Date().toISOString();
    const fingerprint = JSON.stringify({
      threadId,
      conversationId,
      text,
      attachmentIds: Array.isArray(body.attachmentIds) ? body.attachmentIds : [],
    });
    const replay = ({body, statusCode}) => {
      request.featureReplayed = true;
      sendJson(response, {...body, replayed:true}, statusCode);
      return true;
    };
    const queued = followUpQueue?.findSubmission?.(threadId, submissionId);
    let entry = queued || submissionStore?.get(submissionId);
    if (entry) assertSameRequest(entry, fingerprint);
    if (!queued && entry?.state === "pending" && !inFlightSubmissions.has(submissionId)) {
      await recover(submissionId, binding);
      entry = submissionStore.get(submissionId);
    }
    const cached = inFlightSubmissions.get(submissionId);
    if (cached) {
      assertSameRequest(cached, fingerprint);
      return replay(await cached.promise);
    }
    const retryUnaccepted = body.retryUnaccepted === true;
    if (entry && (queued || !retryUnaccepted || entry.state !== "failed")) {
      const result = resolveStoredSubmission(entry);
      if (queued) result.body.itemId = queued.id;
      return replay(result);
    }
    const previous = !entry && museMessages?.submission?.(threadId, submissionId);
    if (previous?.received === "accepted") {
      return replay({body:{threadId,submissionId,turnId:previous.turnId,status:"accepted"},statusCode:202});
    }
    const run = async () => {
      const status = execution.getStatus(threadId);
      const publicFiles = attachments.map(publicAttachment);
      if (followUpQueue?.isCompacting?.(threadId)) {
        const item = await followUpQueue.enqueue({threadId, submissionId, text, fingerprint, explicit:true,
          attachmentIds:attachments.map(file => file.id), attachments:publicFiles, stableDispatchId:submissionId});
        return {statusCode:202,body:{threadId,submissionId,itemId:item?.id,status:"pending"}};
      }
      return deliverInput(context, status, {threadId,submissionId,text,attachments,publicFiles,createdAt,
        employee:employeeDirect ? {id:binding.agentId,runtime:employeeRuntime} : null});
    };
    submissionStore?.begin({ submissionId, threadId, fingerprint, messageId, createdAt }, { retryUnaccepted });
    const submit = followUpQueue?.withThreadLock
      ? followUpQueue.withThreadLock(threadId, run)
      : run();
    inFlightSubmissions.set(submissionId, { fingerprint, promise: submit });
    let responsePayload;
    try {
      responsePayload = await submit;
      if (responsePayload.body.status !== 'pending') submissionStore?.complete(submissionId, responsePayload);
      if (submissionStore) await (submissionStore.save || submissionStore.flush)?.();
    } catch (error) {
      submissionStore?.fail(submissionId, error);
      throw error;
    } finally {
      inFlightSubmissions.delete(submissionId);
    }
    request.linkTurn?.(responsePayload.body.threadId || threadId, responsePayload.body.turnId);
    sendJson(response, responsePayload.body, responsePayload.statusCode);
    return true;
  }
  if (url.pathname === "/api/session/submission" && request.method === "GET") {
    const threadId = String(url.searchParams.get("threadId") || "").trim();
    const submissionId = String(url.searchParams.get("submissionId") || "").trim();
    const conversationId = String(url.searchParams.get("conversationId") || "").trim();
    if (!threadId || !submissionId) {
      sendJson(response, { error: "threadId and submissionId are required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const queued = followUpQueue?.list?.(threadId).find(item =>
      item.submissionId === submissionId || item.dispatchSubmissionId === submissionId);
    const result = { threadId, submissionId, status: "unknown" };
    if (queued) {
      result.status = queued.state === "failed" ? "failed" : "pending";
      result.state = queued.state;
      result.error = queued.error;
      result.itemId = queued.id;
    } else {
      let entry = submissionStore?.get(submissionId, { includeDispatch: true });
      if (entry?.threadId === threadId && entry.state === "pending") {
        await recover(submissionId, binding);
        entry = submissionStore.get(submissionId);
      }
      if (entry && (entry.threadId === threadId || entry.result?.body?.threadId === threadId)) {
        Object.assign(result, resolveStoredSubmission(entry).body, { status:entry.state });
      }
    }
    const receipt = museMessages?.submission(threadId, submissionId);
    const record = context.modelProviders?.executionRecords?.list(threadId)
      .find(row => !row.taskId && row.submissionId === submissionId);
    const current = execution.getStatus(threadId);
    result.turnId ||= record?.turnId || receipt?.turnId;
    result.active = !!(current.active && result.turnId && current.turnId === result.turnId);
    result.state ||= receipt?.state === "reverted" ? "reverted" : record?.state || receipt?.state || result.status;
    result.reason = result.error || record?.reason;
    result.code = record?.code;
    sendJson(response, result);
    return true;
  }
  if (url.pathname === "/api/session/interrupt" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const status = execution.getStatus(threadId);
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    if (body.turnId && body.turnId !== status.turnId) throw Object.assign(Error("当前轮次已更换"), {statusCode:409});
    const hold = agentTasks?.releaseHold?.();
    if (hold || !status.active) {
      const task = agentTasks?.tasks?.().find(task => {
        if (!['delegation','assistant'].includes(task.kind) || task.runtime?.threadId !== threadId || task.cancelRequested) return false;
        if (task.state === 'running') return hold && task.runtime.turnId === status.turnId;
        const resume = task.resume;
        return ['paused', 'queued', 'starting'].includes(task.state) && resume?.job
          && resume.threadId === threadId && resume.turnId === (status.turnId || task.runtime.turnId)
          && (!conversationId || task.conversationId === conversationId);
      });
      if (task) {
        const turnId = task.resume?.turnId || task.runtime.turnId;
        await execution.recordUserStop?.(threadId, turnId);
        await agentTasks.cancelTask(task.id, { suppressContinuation: true });
        await agentTasks.cancelRelatedTasks?.(threadId, turnId);
        sendJson(response, { threadId, turnId, status: 'interrupting' }, 202);
        return true;
      }
    }
    if (status.active && status.turnId) {
      // Commit the stop before the provider emits a terminal event or maintenance resumes the turn.
      await agentTasks?.cancelRelatedTasks?.(threadId, status.turnId);
      await execution.recordUserStop?.(threadId, status.turnId);
    }
    const goalSource = sessionSource(binding);
    let activeGoal = false;
    let pauseError = null;
    try {
      const { goal } = await goalSource.getGoal(threadId, { timeoutMs: 500 });
      activeGoal = goal?.status === "active";
      if (activeGoal) await goalSource.setGoal(threadId, { status: "paused" }, { timeoutMs: 500 });
    } catch (error) { pauseError = error; }
    if (!status.active || !status.turnId) {
      if (pauseError) throw pauseError;
      sendJson(response, activeGoal ? { threadId, status: "paused" } : { error: "当前没有可停止的任务" }, activeGoal ? 202 : 409);
      return true;
    }
    if (isEmployeeDirectBinding(binding)) await employeeRuntime.interrupt(binding.agentId, status.turnId);
    else await conversations.interrupt(threadId, status.turnId);
    sendJson(response, {
      threadId, turnId: status.turnId, status: "interrupting", pausedGoal: activeGoal && !pauseError,
      ...(pauseError && { goalWarning: activeGoal
        ? "已请求停止当前回复。目标暂停请求出错，请检查目标是否仍在运行。"
        : "已请求停止当前回复。读取目标状态失败，请检查目标栏。" }),
    }, 202);
    return true;
  }
  return false;
  };
};
