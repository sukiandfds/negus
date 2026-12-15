import { randomUUID } from "node:crypto";
import { clean, statusError } from "../models/model-provider-config.mjs";
import { clearEarlyEvents, replayEarlyEvents } from "../execution/early-events.mjs";
import { steerTurn } from "../execution/protocol.mjs";
import { turnExecutionPolicy } from "../execution/execution-policy.mjs";
import { inputFromAttachments } from "../conversations/attachment-input.mjs";
import { startDirectTurn } from "../conversations/conversation-provider-handoff.mjs";
import { conversationPrompt, modelContext } from "../conversations/conversation-prompt.mjs";
import { nativeThreadId, routeForEmployee } from "./employee-model.mjs";
import { modelFailure } from "../models/model-execution-records.mjs";
import { idleStatus, isWaiting } from "./events.mjs";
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
    } else {
      const live = statusFor(employeeId);
      if (!live.active || live.turnId !== snapshot.turnId || !isWaiting(live.phase)) publishStatus(employeeId, snapshot);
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
        if (error.uncertainSteer) {
          const live = statusFor(employee.id);
          if (live.phase === "submitted" && live.turnId === submission.snapshot.turnId) publishStatus(employee.id, submission.snapshot);
          throw handled(error);
        }
        const native = await readAuthoritativeStatus(threadId, registry.require(employee.id));
        if (events.closed) throw error;
        if (!native.known || native.active || !isEndedTurnError(error)) {
          restoreAfterSteer(submission, native, error);
          throw handled(error);
        }
        // The turn ended during submission. Retry once with the same input and submission ID.
        submission.requestMethod = "turn/start";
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
      additionalContext: modelContext(employee.model),
    }, {
      topics: topicRecords, nativeThreadId: nativeThreadId(employee), assertExecution,
      onDispatch: () => latency?.markOperation(threadId,attempted.submissionId,"dispatch"),
      firstHandoff: Boolean(employee.historySegments?.length && employee.modelSwitchPending),
    });
  }

  async function acceptTurn(submission, employee, result, fallbackTurnId) {
    const { attempted, requestMethod, threadId, conversationId, snapshot } = submission;
    const { submissionId: requestId, text } = attempted;
    if (growthService?.suggestFromMessage) {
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
      if (steering && current.phase === "submitted" && current.turnId === snapshot.turnId) publishStatus(employee.id, snapshot);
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
    if (current.active && (!current.turnId || current.turnId === turnId)) {
      const processing = ["submitted", "working"].includes(current.phase);
      const patch = processing ? { phase: "working", label: "正在处理", active: true } : {};
      if (isWaiting(current.phase)) patch.active = true;
      publishStatus(employee.id, { ...patch, turnId });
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
    markSubmitted(submission, initial.active ? initial.turnId : "");
    try {
      if (!resumedHere || archived) await resumeThread(threadId, registry.require(employeeId));
      assertOpen();
      const client = await clientForThread(threadId, registry.require(employeeId));
      assertOpen();
      const input = await inputFromAttachments(attempted.text, attempted.attachments, { pluginActor: employeeId });
      assertOpen();
      const current = statusFor(employeeId);
      if (current.turnId && current.turnId === submission.snapshot.turnId && current.phase !== "submitted") {
        submission.snapshot = current;
      }
      const native = await readAuthoritativeStatus(threadId, registry.require(employeeId));
      assertOpen();
      const live = native.known ? native : current;
      const expectedTurnId = live.active ? live.turnId : "";
      markSubmitted(submission, expectedTurnId);
      const result = await requestTurn(submission, employee, client, input, expectedTurnId);
      assertOpen();
      return await acceptTurn(submission, employee, result, current.turnId);
    } catch (error) {
      await publishFailure(submission, error);
      throw error;
    }
  }

  return async function sendMessage({ employeeId, text, attachments = [], requestId = "" }) {
    const beforePrepare = latency?.now();
    await modelChanges.get(employeeId);
    await reconcileEmployeeIdle(employeeId);
    await models.assertSendAvailable(employeeId);
    const employee = registry.require(employeeId);
    const cleanText = String(text || "").trim();
    if (!cleanText && !attachments.length) throw statusError("消息不能为空", 400);
    if (cleanText.length > 32000) throw statusError("消息过长", 413);
    const snapshot = statusFor(employee.id);
    const pending = pendingForSend(employee, snapshot);
    const route = pending || employee;
    const attempted = {
      ...routeForEmployee(route), threadId: employee.mainThreadId, reasoningEffort: route.reasoningEffort,
      submissionId: clean(requestId, 120) || randomUUID(), text: cleanText, attachments,
    };
    Object.assign(attempted, modelProviders?.channelContext?.(attempted.modelProviderId)
      || modelProviders?.channelAvailability?.(attempted.modelProviderId));
    if (sendLocks.has(employee.id)) throw statusError("员工消息正在提交", 409);
    const submission = {
      employeeId: employee.id, snapshot, attempted, threadId: "", requestMethod: "", latencyReceivedAt:beforePrepare,
      earlyEvents: [], earlyCompletionWithoutTurnId: null, replaying: false,
    };
    sendLocks.set(employee.id, submission);
    submission.promise = submit(submission, employee, pending);
    try {
      return await submission.promise;
    } catch (error) {
      if (submission.threadId && !error.uncertainSteer) latency?.markOperation(submission.threadId,attempted.submissionId,"submit_failed");
      if (records && attempted.threadId && !error.uncertainSteer && error.code !== 'EMPLOYEE_RUNTIME_CLOSED') {
        const failure = records.fail(attempted, error);
        if (failure.code !== 'execution_failed' || !error.statusCode) error.message = failure.reason;
      }
      throw error;
    } finally {
      if (sendLocks.get(employee.id) === submission) sendLocks.delete(employee.id);
      clearEarlyEvents(submission);
    }
  };
}
