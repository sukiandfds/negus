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
  if (id.startsWith("muse-")) throw Object.assign(Error("提交编号已保留"), { statusCode: 400 });
  return id;
}

export function assertTurnReady(status) {
  if (status.active && !status.turnId) throw Object.assign(new Error("Codex 正在启动当前任务，请稍后再试"), { statusCode: 409 });
}

export const submitThreadInput = (conversations, status, threadId, text, attachments, submissionId) =>
  status.active ? conversations.steerMessage(threadId, status.turnId, text, attachments, submissionId)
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
    if (status.active && !modelPolicy?.queueSteer) {
      throw Object.assign(Error("当前任务运行中，请在完成后切换模型"), { statusCode: 409 });
    }
    if (!status.active) {
      appliedSettings = await applySubmissionModel({ conversations, employee }, threadId, modelSettings, {
        allowProviderSwitch: modelPolicy?.allowProviderSwitch !== false,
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
  if (status.active && execution.getStatus(threadId).turnId !== status.turnId)
    throw Object.assign(Error("当前轮次已更换，请重新发送"), { statusCode: 409 });
  if (!isRestartContinuation(submissionId)) {
    const parts = input.parts || [{ submissionId, text, attachments: publicFiles, createdAt,
      queueSubmissionId, ...(actor || museMessages?.actorFor(threadId, submissionId)) }];
    for (const part of parts) publishSubmitted(publishThreadEvent, { threadId, ...part });
  }
  const send = () => {
    if (employee) return employee.runtime.sendMessage({employeeId:employee.id,text,attachments,requestId:submissionId});
    return submitThreadInput(conversations, status, threadId, text, attachments, submissionId);
  };
  const receipt = await submitWithReceipt(execution, threadId, submissionId, status, send);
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
