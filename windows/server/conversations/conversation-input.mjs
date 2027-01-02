import { withSender, webSender } from '../execution/message-sender.mjs';
import { recoverSubmission, submissionReceipt } from "./submission-recovery.mjs";
import { applySubmissionModel } from "./submission-model-settings.mjs";
import { isRestartContinuation, optimisticMessageId } from "./message-identity.mjs";

export function submissionIdFor(value, threadId, actor, messages) {
  if (actor) {
    if (messages.submission(threadId,value)?.actor !== actor)
      throw Object.assign(Error("消息来源与提交记录不符"), {statusCode:403});
    return value;
  }
  const id = String(value || "").trim().slice(0, 160);
  if (/^(?:muse-|restart:|result:|progress:|handoff:)/.test(id)) throw Object.assign(Error("提交编号已保留"), { statusCode: 400 });
  return id;
}

export function assertTurnReady(status) {
  if (status.active && !status.turnId) throw Object.assign(new Error("Codex 正在启动当前任务，请稍后再试"), { statusCode: 409 });
}

export const submitThreadInput = (conversations, status, threadId, text, attachments, submissionId, ...options) =>
  status.active ? conversations.steerMessage(threadId, status.turnId, text, attachments, submissionId, ...options)
    : conversations.sendMessage(threadId, text, attachments, submissionId);

export async function deliverInput(context, status, input) {
  const { execution, conversations, museMessages, publishThreadEvent, latency } = context;
  const { threadId, submissionId, text, attachments, publicFiles, employee, createdAt, queueSubmissionId, actor, modelSettings, modelPolicy } = input;
  latency?.markOperation(threadId,submissionId,"preparing");
  const external = submissionId.startsWith("muse-");
  if (external) await museMessages.checkSubmission(threadId, submissionId, attachments);
  if (!employee) assertTurnReady(status);
  if (!status.active && (!modelSettings || modelSettings.initialOnly)) {
    const confirmedUnaccepted = async (selectedThreadId, selectedId) => {
      const store = context.submissionStore;
      if (selectedThreadId !== threadId || selectedId === submissionId || !store) return false;
      let entry = store.get(selectedId);
      if (entry?.threadId !== threadId) return false;
      if (entry.state === "pending") {
        await recoverSubmission(store, selectedId, null, {
          ...context,
          ...(employee && { readSubmissionHistory: (_id, options) => employee.runtime.readSession(employee.id, options) }),
        });
        entry = store.get(selectedId);
      }
      if (entry?.state === "pending") {
        throw Object.assign(Error("上一条消息仍待确认，请先核对提交状态"), { statusCode: 409 });
      }
      return entry?.state === "failed";
    };
    if (employee) await employee.runtime.restoreFailedModel?.(employee.id, confirmedUnaccepted);
    else await conversations.restoreFailedModel?.(threadId, confirmedUnaccepted);
  }
  let appliedSettings;
  if (modelSettings) {
    if (status.active && !modelSettings.whenIdle && !modelPolicy?.queueSteer) {
      throw Object.assign(Error("当前任务运行中，请在完成后切换模型"), { statusCode: 409 });
    }
    if (!status.active) {
      appliedSettings = await applySubmissionModel({ conversations, employee }, threadId, modelSettings, {
        requireContinue: modelPolicy?.requireContinue === true,
        allowRetired: modelPolicy?.allowRetired === true,
        selectionSubmission: submissionId,
        initialOnly: modelSettings.initialOnly === true,
        continueSubmission: modelSettings.continueCurrent ? submissionId : "",
      });
    }
  }
  if (employee) await employee.runtime.assertSendAvailable?.(employee.id);
  else await conversations.assertSendAvailable?.(threadId, { active: status.active, sending: true });
  if (input.answerTurnId && execution.questions?.get(threadId)?.turnId !== input.answerTurnId)
    throw Object.assign(Error("该问题已结束，请查看原对话"), { statusCode: 409 });
  if (status.active && execution.getStatus(threadId).turnId !== status.turnId)
    throw Object.assign(Error("当前轮次已更换，请重新发送"), { statusCode: 409 });
  const parts = isRestartContinuation(submissionId) ? [] : input.parts || [{ submissionId, text, attachments: publicFiles, createdAt,
    queueSubmissionId, ...(actor || museMessages?.actorFor(threadId, submissionId)) }];
  const publishParts = () => {
    for (const part of parts) publishSubmitted(publishThreadEvent, { threadId, ...part });
  };
  if (!input.answerTurnId) publishParts();
  const send = () => {
    if (employee) return employee.runtime.sendMessage({
      answerTurnId:input.answerTurnId, answerAfterCompletion:Boolean(input.answerTurnId && !status.active),
      employeeId:employee.id,text,attachments,requestId:submissionId});
    return submitThreadInput(conversations, status, threadId, text, attachments, submissionId,
      ...(input.answerTurnId ? [{answerTurnId:input.answerTurnId}] : []));
  };
  const sender = input.messageSender || (external
    ? museMessages.senderFor?.(threadId, submissionId) || {kind:'unknown',source:'mcp'}
    : webSender);
  const receipt = await withSender(submissionId, sender,
    () => submitWithReceipt(execution, threadId, submissionId, status, send));
  if (input.answerTurnId) publishParts();
  // Analyze only accepted user input. Model latency must never delay the receipt.
  if (sender.kind === "user") context.topicRecords?.focus?.submitted(receipt.body.threadId, parts);
  if (appliedSettings?.modelProvider) receipt.body.modelProviderId = appliedSettings.modelProvider;
  latency?.bindOperation(threadId,submissionId,receipt.body.turnId);
  latency?.markOperation(threadId,submissionId,"runtime_ack");
  if (external) {
    try { museMessages.linkTurn(threadId, submissionId, receipt.body.turnId, !status.active || status.turnId !== receipt.body.turnId); }
    catch (error) { console.warn("[submission] 回执关联失败", error.message); }
  }
  return receipt;
}

export async function submitWithReceipt(execution, threadId, submissionId, status, send) {
  let result;
  try { result = await send(); }
  catch (error) {
    const turnId = execution.acceptedTurn?.(threadId, submissionId);
    if (!turnId || error.code === "MODEL_CHANNEL_BALANCE" || error.modelExecutionFailed) throw error;
    result = { turnId, recovered: true };
  }
  return submissionReceipt(threadId, submissionId, status, result);
}

export function publishSubmitted(publish, { threadId, submissionId, text, attachments, createdAt, messageId = optimisticMessageId(submissionId), ...metadata }) {
  publish(threadId, { ...metadata, type: "user_message_submitted", threadId, submissionId, messageId, text, attachments, createdAt });
}

export const acceptedInputEvent = (threadId, submissionId, turnId, extra) => ({
  ...extra, type: "user_message_accepted", threadId, submissionId, turnId,
});

export async function sendQueuedConversation(conversations,threadId,text,attachments,requestId) {
  let session;
  try { session=await conversations.findSession(threadId,"all",{limit:1}); }
  catch(error){ if(error.statusCode!==404 && (error.statusCode || !/no persisted turns/i.test(error.message)))throw error; }
  // New threads are registered before their first turn has any history.
  session ??= (await conversations.listSessions("all",false)).find(s=>s.threadId===threadId);
  if(!session || session.archived)throw new Error("目标对话已归档或不可用");
  return conversations.sendMessage(threadId,text,attachments,requestId);
}
