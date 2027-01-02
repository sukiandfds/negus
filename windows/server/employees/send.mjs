import { currentSender } from '../execution/message-sender.mjs';
import { randomUUID } from "node:crypto";
import { clean, statusError } from "../models/model-provider-config.mjs";
import { clearEarlyEvents, replayEarlyEvents } from "../execution/early-events.mjs";
import { steerTurn } from "../execution/protocol.mjs";
import { turnExecutionPolicy } from "../execution/execution-policy.mjs";
import { inputFromAttachments } from "../conversations/attachment-input.mjs";
import { startDirectTurn } from "../conversations/conversation-provider-handoff.mjs";
import { conversationPrompt } from "../conversations/conversation-prompt.mjs";
import { nativeThreadId, routeForEmployee } from "./employee-model.mjs";
import { modelFailure } from "../models/model-execution-records.mjs";
import { idleStatus } from "./events.mjs";
import { pendingForSend } from "./models.mjs";

const isOccupiedError = (error) => error?.statusCode === 409 || /already active|already running|in progress|busy|occupied/iu.test(String(error?.message || error));
const isEndedTurnError = (error) => (error?.statusCode === 409 || error?.nativeRejectedMethod === "turn/steer")
  && /turn.*(?:ended|inactive|not active|no longer active|finished|completed)|(?:ended|inactive|not active|no longer active|finished|completed).*turn/iu.test(String(error?.message || error));

function handled(error) {
  if (error && typeof error === "object") error.submissionStateHandled = true;
  return error;
}

export function employeeSender({
  registry, latency, modelProviders, projectRoot, topicRecords, growthService, events, models,
  modelChanges, sendLocks, ensureOpen, restoreArchivedThread, readAuthoritativeStatus, threads,
}) {
  const { statusFor, publishStatus, handleProtocolMessage } = events;
  const { reconcileEmployeeIdle, resumeThread, clientForThread, freshThreads } = threads;
  const records = modelProviders?.executionRecords;

  function assertOpen() {
    if (!events.closed) return;
    const error = statusError("员工运行时已关闭", 503);
    error.code = "EMPLOYEE_RUNTIME_CLOSED";
    throw error;
  }

  function markSubmitted(submission, turnId) {
    submission.requestMethod = turnId ? "turn/steer" : "turn/start";
    const current = statusFor(submission.employeeId);
    if (turnId) {
      if (!current.active || current.turnId !== turnId)
        publishStatus(submission.employeeId, { phase: "working", label: "正在处理", detail: "", active: true, turnId });
      return;
    }
    if (current.phase === "submitted" && !current.turnId) return;
    publishStatus(submission.employeeId, { phase: "submitted", label: "已提交", detail: "", active: true, turnId });
  }

  function restoreAfterSteer({ employeeId, snapshot }, native, error) {
    if (native.known && !native.active) {
      publishStatus(employeeId, idleStatus());
    } else if (native.known && native.turnId && native.turnId !== snapshot.turnId) {
      publishStatus(employeeId, {
        phase: "occupied", label: "被占用中", detail: String(error?.message || error),
        active: true, turnId: native.turnId,
      });
    }
  }

  async function requestTurn(submission, employee, client, input, expectedTurnId) {
    const { attempted, threadId } = submission;
    const params = { threadId, input, clientUserMessageId: attempted.submissionId };
    const assertExecution = () => Object.assign(attempted, modelProviders?.assertChannelAvailable?.(attempted.modelProviderId));
    assertOpen();
    if (expectedTurnId) {
      try {
        assertExecution();
        return await steerTurn(client, params, expectedTurnId, { latency });
      } catch (error) {
        if (events.closed) throw error;
        if (error.uncertainSteer) throw handled(error);
        const native = await readAuthoritativeStatus(threadId, registry.require(employee.id));
        if (events.closed) throw error;
        if (submission.answerTurnId || !native.known || native.active || !isEndedTurnError(error)) {
          restoreAfterSteer(submission, native, error);
          throw handled(error);
        }
        // The turn ended during submission. Retry once with the same input and submission ID.
        clearEarlyEvents(submission);
        publishStatus(employee.id, idleStatus());
        markSubmitted(submission, "");
        assertOpen();
      }
    }
    return startDirectTurn(client, {
      ...params,
      cwd: clean(employee.projectRoot, 400) || projectRoot,
      ...turnExecutionPolicy,
      developerInstructions: conversationPrompt(employee.instructions),
      ...(employee.model ? { model: employee.model } : {}),
      ...(employee.reasoningEffort ? { effort: employee.reasoningEffort } : {}),
    }, {
      topics: topicRecords, nativeThreadId: nativeThreadId(employee), assertExecution,
      onDispatch: () => latency?.markOperation(threadId,attempted.submissionId,"dispatch"),
      firstHandoff: Boolean(employee.historySegments?.length && employee.modelSwitchPending),
    });
  }

  async function acceptTurn(submission, employee, result, fallbackTurnId) {
    const { attempted, requestMethod, threadId, conversationId } = submission;
    const { submissionId: requestId, text } = attempted;
    if (currentSender(requestId).kind === 'user' && growthService?.suggestFromMessage) {
      void Promise.resolve().then(() => growthService.suggestFromMessage(employee.id, text, requestId))
        .catch(error => console.warn(`[employee-runtime] memory suggestion failed: ${String(error?.message || error)}`));
    }
    freshThreads.delete(threadId);
    const current = statusFor(employee.id);
    const steering = requestMethod === "turn/steer";
    const turnId = clean(result?.turn?.id || result?.turnId || (steering ? fallbackTurnId : ""), 160);
    if (!steering && !turnId) throw statusError("Codex 未返回当前任务编号，无法确认执行状态", 502);
    if (current.active && current.turnId && current.turnId !== turnId) {
      clearEarlyEvents(submission);
      throw handled(statusError("响应属于其他任务，已忽略", 409));
    }
    assertOpen();
    submission.boundTurnId = turnId;
    latency?.bindOperation(threadId, requestId, turnId);
    latency?.markOperation(threadId, requestId, "runtime_ack");
    records?.active({ ...attempted, turnId });
    const receipt = {
      requestId, employeeId: employee.id, conversationId, threadId,
      status: steering ? "steered" : "inProgress", turnId,
    };
    if (!steering && employee.modelSwitchPending) await models.recordSwitch(employee, receipt);
    if (!steering && current.active && current.phase === "submitted") {
      publishStatus(employee.id, { phase: "working", label: "正在处理", active: true, turnId });
    }
    if (!events.closed) replayEarlyEvents(submission, turnId, handleProtocolMessage);
    return receipt;
  }

  async function publishFailure({ employeeId, threadId }, error) {
    if (events.closed || error?.submissionStateHandled) return;
    const detail = String(error?.message || error);
    if (!isOccupiedError(error)) {
      publishStatus(employeeId, {
        ...idleStatus(), phase: "failed", label: "提交失败", detail: records ? modelFailure(error).reason : detail,
      });
      return;
    }
    const native = await readAuthoritativeStatus(threadId, registry.require(employeeId));
    if (events.closed) return;
    publishStatus(employeeId, native.known && !native.active ? { ...idleStatus(), detail } : {
      phase: "occupied", label: "被占用中", active: true, detail, turnId: native.active ? native.turnId : "",
    });
  }

  async function submit(submission, employee, pending) {
    const { employeeId, attempted } = submission;
    assertOpen();
    if (pending) employee = await models.applyPending(employeeId, pending);
    assertOpen();
    const { binding, threadId, resumedHere } = await ensureOpen(employeeId);
    attempted.threadId = threadId;
    assertOpen();
    submission.threadId = threadId;
    submission.conversationId = binding.conversationId;
    latency?.begin({ thread:threadId, employee:employeeId, conversation:binding.conversationId,
      submission:attempted.submissionId, at:submission.latencyReceivedAt, ensure:true });
    latency?.markOperation(threadId,attempted.submissionId,"preparing",submission.latencyReceivedAt);
    const archived = registry.require(employeeId).conversationArchived;
    if (archived) await restoreArchivedThread(employeeId, {
      threadId, runtimeClient: await clientForThread(threadId, registry.require(employeeId)),
    });
    assertOpen();
    const initial = statusFor(employeeId);
    if (!initial.active) markSubmitted(submission, "");
    try {
      if (!resumedHere || archived) await resumeThread(threadId, registry.require(employeeId));
      assertOpen();
      const client = await clientForThread(threadId, registry.require(employeeId));
      assertOpen();
      const input = await inputFromAttachments(attempted.text, attempted.attachments, { pluginActor: employeeId });
      assertOpen();
      const current = statusFor(employeeId);
      const native = await readAuthoritativeStatus(threadId, registry.require(employeeId));
      assertOpen();
      // A native read can finish after a newer turn event has already arrived.
      const latest = statusFor(employeeId);
      const live = native.known && latest === current ? native : latest;
      const expectedTurnId = live.active ? live.turnId : "";
      if (submission.answerTurnId && (submission.answerAfterCompletion ? live.active : expectedTurnId !== submission.answerTurnId))
        throw statusError("原轮次已结束或切换，请查看当前对话", 409);
      markSubmitted(submission, expectedTurnId);
      const result = await requestTurn(submission, employee, client, input, expectedTurnId);
      assertOpen();
      return await acceptTurn(submission, employee, result, expectedTurnId);
    } catch (error) {
      if (submission.requestMethod === "turn/start") await publishFailure(submission, error);
      throw error;
    }
  }

  return async function sendMessage({ employeeId, answerTurnId, answerAfterCompletion, text, attachments = [], requestId = "" }) {
    const beforePrepare = latency?.now();
    await modelChanges.get(employeeId);
    await reconcileEmployeeIdle(employeeId);
    await models.assertSendAvailable(employeeId);
    const employee = registry.require(employeeId);
    const cleanText = answerTurnId ? text : String(text || "").trim();
    if (!cleanText && !attachments.length) throw statusError("消息不能为空", 400);
    if (cleanText.length > 32000) throw statusError("消息过长", 413);
    const snapshot = statusFor(employee.id);
    const pending = pendingForSend(employee, snapshot);
    const route = pending || employee;
    const attempted = {
      ...routeForEmployee(route), threadId: employee.mainThreadId, reasoningEffort: route.reasoningEffort,
      submissionId: clean(requestId, 160) || randomUUID(), text: cleanText, attachments,
    };
    Object.assign(attempted, modelProviders?.channelContext?.(attempted.modelProviderId)
      || modelProviders?.channelAvailability?.(attempted.modelProviderId));
    if (sendLocks.has(employee.id)) throw statusError("员工消息正在提交", 409);
    const submission = {
      employeeId: employee.id, answerTurnId, answerAfterCompletion, snapshot, attempted, threadId: "", requestMethod: "", latencyReceivedAt:beforePrepare,
      earlyEvents: [], earlyCompletionWithoutTurnId: null, replaying: false,
    };
    sendLocks.set(employee.id, submission);
    submission.promise = submit(submission, employee, pending);
    try {
      return await submission.promise;
    } catch (error) {
      if (submission.threadId && !error.uncertainSteer) latency?.markOperation(submission.threadId,attempted.submissionId,"submit_failed");
      if (records && attempted.threadId && !error.uncertainSteer && error.code !== 'EMPLOYEE_RUNTIME_CLOSED') {
        const failure = records.fail(answerTurnId ? {...attempted, text:undefined} : attempted, error);
        if (failure.code !== 'execution_failed' || !error.statusCode) error.message = failure.reason;
      }
      throw error;
    } finally {
      if (sendLocks.get(employee.id) === submission) sendLocks.delete(employee.id);
      clearEarlyEvents(submission);
    }
  };
}
