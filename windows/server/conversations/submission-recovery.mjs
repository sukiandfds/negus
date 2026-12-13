import { submissionReceipt } from "./conversation-input.mjs";
import { isOptimisticId, submissionIdOf } from "./message-identity.mjs";

export async function lookupSubmission({ threadId, submissionId, createdAt }, binding,
  { execution, modelProviders, conversations, employeeRuntime, isEmployeeDirectBinding }) {
  const attempt = modelProviders?.executionRecords?.list(threadId)
    .find(row => !row.taskId && row.submissionId === submissionId);
  const accepted = turnId => submissionReceipt(threadId, submissionId, {}, {
    turnId, recovered: true, status: "accepted",
  });
  const turnId = execution.acceptedTurn?.(threadId, submissionId) || attempt?.turnId;
  if (turnId) return accepted(turnId);

  const options = { readOnly: true, includeEventTimes: true };
  const history = isEmployeeDirectBinding(binding)
    ? await employeeRuntime.readSession(binding.agentId, options)
    : await conversations.findSession(threadId, "all", options);
  if (!history || (history.threadId && history.threadId !== threadId)) return;
  const users = history.messages.filter(m => m.role === "user" && !isOptimisticId(m.id));
  const matches = message => submissionIdOf(message) === submissionId;
  const match = history.userMessageEvents?.find(matches) || users.find(matches);
  const received = execution.acceptedTurn?.(threadId, submissionId);
  if (received || match) return accepted(received || match.protocolTurnId || match.turnId || "");

  // Partial history and unidentified recent inputs cannot rule out delivery.
  if (history.hasMore || execution.getStatus(threadId).active || attempt?.state === "running"
    || users.some(m => !submissionIdOf(m) && Date.parse(m.createdAt) >= Date.parse(createdAt))) return;
  return { error: attempt?.reason || "发送中断，未找到接收记录，请重试" };
}
