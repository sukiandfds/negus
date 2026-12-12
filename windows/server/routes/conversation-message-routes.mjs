import { assertSameRequest } from "../request-fingerprint.mjs";
import { assertTurnReady, publishSubmitted, submitThreadInput } from "../conversation-input.mjs";
import { optimisticMessageId } from "../message-identity.mjs";
import { resolveIncoming } from "../cos-attachments.mjs";
import { randomUUID } from "node:crypto";
import { readJson, sendJson } from "../http/request-utils.mjs";

export const createConversationMessageRoutes = ({ conversations, execution, followUpQueue, media, submissionStore, publishThreadEvent, employeeRuntime, agentTasks, authorizeAgentThread, isEmployeeDirectBinding, sessionSource, publicAttachment }) => {
  const inFlightSubmissions = new Map();
  const submissionTtlMs = 60000;
  const maxSubmissions = 200;

  const resolveStoredSubmission = async (entry) => {
    if (!entry) return null;
    if (entry.state === "accepted" && entry.result) return entry.result;
    if (entry.state === "failed") return { body: { error: entry.error || "指令发送失败", submissionId: entry.submissionId }, statusCode: 409 };
    return { body: { threadId: entry.threadId, submissionId: entry.submissionId, status: "pending" }, statusCode: 202 };
  };

  const rememberSubmission = (submissionId, fingerprint, promise) => {
    if (!submissionId) return promise;
    const existing = inFlightSubmissions.get(submissionId);
    if (existing) {
      assertSameRequest(existing, fingerprint);
      return existing.promise;
    }
    const timer = setTimeout(() => {
      if (inFlightSubmissions.get(submissionId)?.promise === promise) inFlightSubmissions.delete(submissionId);
    }, submissionTtlMs);
    timer.unref?.();
    inFlightSubmissions.set(submissionId, { fingerprint, promise, timer });
    while (inFlightSubmissions.size > maxSubmissions) {
      const oldestId = inFlightSubmissions.keys().next().value;
      const oldest = inFlightSubmissions.get(oldestId);
      clearTimeout(oldest?.timer);
      inFlightSubmissions.delete(oldestId);
    }
    void promise.catch(() => {
      const entry = inFlightSubmissions.get(submissionId);
      if (entry?.promise === promise) {
        clearTimeout(entry.timer);
        inFlightSubmissions.delete(submissionId);
      }
    });
    return promise;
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
    const submissionId = String(body.submissionId || "").trim().slice(0, 160) || randomUUID();
    const messageId = optimisticMessageId(submissionId);
    const createdAt = new Date().toISOString();
    const fingerprint = JSON.stringify({
      threadId,
      conversationId,
      text,
      attachmentIds: Array.isArray(body.attachmentIds) ? body.attachmentIds : [],
    });
    const cachedSubmission = inFlightSubmissions.get(submissionId);
    if (cachedSubmission) {
      assertSameRequest(cachedSubmission, fingerprint);
      const cachedResult = await cachedSubmission.promise;
      sendJson(response, cachedResult.body, cachedResult.statusCode);
      return true;
    }
    const retryUnaccepted = body.retryUnaccepted === true;
    const storedSubmission = submissionStore?.get(submissionId);
    if (storedSubmission) {
      assertSameRequest(storedSubmission, fingerprint);
      if (!(retryUnaccepted && storedSubmission.state === "failed")) {
        const resolved = await resolveStoredSubmission(storedSubmission);
        sendJson(response, resolved.body, resolved.statusCode);
        return true;
      }
    }
    const run = async () => {
      const status = execution.getStatus(threadId);
      if (!employeeDirect) assertTurnReady(status);
      if (employeeDirect) await employeeRuntime.assertSendAvailable?.(binding.agentId);
      else await conversations.assertSendAvailable?.(threadId, { active: status.active });
      publishSubmitted(publishThreadEvent, { threadId, submissionId, text, attachments: attachments.map(publicAttachment), createdAt });
      let result;
      try {
        if (employeeDirect) {
          result = await employeeRuntime.sendMessage({
            employeeId: binding.agentId,
            text,
            attachments,
            requestId: submissionId,
          });
        } else {
          result = await submitThreadInput(conversations, status, threadId, text, attachments, submissionId);
        }
      } catch (error) {
        if (employeeDirect || error.code === 'MODEL_CHANNEL_BALANCE' || error.modelExecutionFailed) throw error;
        const recovered = execution.getStatus(threadId);
        if (status.active || !recovered.turnId || recovered.turnId === status.turnId) throw error;
        return {
          body: { threadId, turnId: recovered.turnId, status: "inProgress", recovered: true, submissionId, messageId },
          statusCode: 202,
        };
      }
      return {
        body: {
          threadId: result.threadId || threadId,
          turnId: employeeDirect ? result.turnId || "" : status.active ? status.turnId : result.turn?.id || "",
          status: employeeDirect ? result.status || "inProgress" : status.active ? "steered" : result.turn?.status || "inProgress",
          submissionId,
          messageId,
          ...(result.migratedFromThreadId ? { migratedFromThreadId: result.migratedFromThreadId } : {}),
        },
        statusCode: 202,
      };
    };
    const persistentEntry = submissionStore?.begin({
      submissionId,
      threadId,
      fingerprint,
      messageId,
      createdAt,
    }, { retryUnaccepted });
    if (persistentEntry?.state === "accepted" && persistentEntry.result) {
      sendJson(response, persistentEntry.result.body, persistentEntry.result.statusCode);
      return true;
    }
    const submit = followUpQueue?.withThreadLock
      ? followUpQueue.withThreadLock(threadId, run)
      : run();
    const accepted = rememberSubmission(submissionId, fingerprint, submit);
    let responsePayload;
    try {
      responsePayload = await accepted;
      submissionStore?.complete(submissionId, responsePayload);
    } catch (error) {
      submissionStore?.fail(submissionId, error);
      throw error;
    }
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
    await authorizeAgentThread({ threadId, conversationId });
    const entry = submissionStore?.get(submissionId);
    const resultThreadId = entry?.result?.body?.threadId || "";
    if (!entry || (entry.threadId !== threadId && resultThreadId !== threadId)) {
      sendJson(response, { threadId, submissionId, status: "unknown" });
      return true;
    }
    const resolved = await resolveStoredSubmission(entry);
    if (resolved?.body?.error) {
      sendJson(response, { ...resolved.body, status: "failed" });
      return true;
    }
    sendJson(response, {
      ...resolved.body,
      status: entry.state === "accepted" || resolved.body.status !== "pending" ? "accepted" : "pending",
    });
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
    const hold = agentTasks?.releaseHold?.();
    if (hold || !status.active) {
      const task = agentTasks?.tasks?.().find(task => {
        if (task.kind !== 'delegation' || task.runtime?.threadId !== threadId || task.cancelRequested) return false;
        if (task.state === 'running') return hold && task.runtime.turnId === status.turnId;
        const resume = task.resume;
        return task.state === 'paused' && resume?.job && (resume.job === hold || resume.verificationPending)
          && resume.threadId === threadId && resume.turnId === task.runtime.turnId
          && (!conversationId || task.conversationId === conversationId);
      });
      if (task) {
        await agentTasks.cancelTask(task.id, { suppressContinuation: true });
        await agentTasks.cancelRelatedTasks?.(threadId, task.runtime.turnId);
        sendJson(response, { threadId, turnId: task.runtime.turnId, status: 'interrupting' }, 202);
        return true;
      }
    }
    const goalSource = sessionSource(binding);
    let pausedGoal = false;
    let pauseError = null;
    try {
      const { goal } = await goalSource.getGoal(threadId, { timeoutMs: 500 });
      if (goal?.status === "active") {
        await goalSource.setGoal(threadId, { status: "paused" }, { timeoutMs: 500 });
        pausedGoal = true;
      }
    } catch (error) { pauseError = error; }
    if (!status.active || !status.turnId) {
      if (pauseError) throw pauseError;
      sendJson(response, pausedGoal ? { threadId, status: "paused" } : { error: "当前没有可停止的任务" }, pausedGoal ? 202 : 409);
      return true;
    }
    if (isEmployeeDirectBinding(binding)) await employeeRuntime.interrupt(binding.agentId, status.turnId);
    else await conversations.interrupt(threadId, status.turnId);
    await agentTasks?.cancelRelatedTasks?.(threadId, status.turnId);
    if (pauseError) throw pauseError;
    sendJson(response, { threadId, turnId: status.turnId, status: "interrupting" }, 202);
    return true;
  }
  return false;
  };
};
