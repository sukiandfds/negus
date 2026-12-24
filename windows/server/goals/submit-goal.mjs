import { applySubmissionModel } from "../conversations/submission-model-settings.mjs";
import { publishSubmitted } from "../conversations/conversation-input.mjs";

export async function submitGoal({ source, employee, execution, publishThreadEvent }, {
  threadId, submissionId, text, attachments, modelSettings, goalRequest, queueSubmissionId,
}, goalAttachments) {
  const { status, author, hasObjective } = goalRequest;
  let { tokenBudget } = goalRequest;
  const objectiveText = hasObjective ? text.replace(/^\/goal(?:\s+|$)/iu, "").trim() : undefined;
  let objective = objectiveText === undefined ? undefined : [
    objectiveText,
    ...goalAttachments.map((file) => file.mimeType?.startsWith("image/")
      ? "Referenced image files:\n- " + file.name + ": " + file.path
      : "Referenced pasted text files:\n- pasted text file: " + file.path + ". Read this file before continuing."),
  ].filter(Boolean).join("\n\n");
  if (hasObjective && (!objective || objective.length > 1000000))
    throw Object.assign(Error("请填写目标并将目标和附件说明控制在一百万字符内"), {statusCode:400});
  if (modelSettings && !execution.getStatus?.(threadId)?.active) {
    // A provider handoff creates a new native thread. A resume needs the
    // existing objective there, without a second transcript message.
    const resume = objective === undefined && status === "active" && (employee || modelSettings.continueCurrent);
    const previous = resume && (await source.getGoal(threadId)).goal;
    const before = previous && (employee ? await employee.runtime.getModelSelection(employee.id)
      : await source.getModelSelection(threadId));
    const applied = await applySubmissionModel({ conversations: source, employee }, threadId, modelSettings, {
      requireContinue: true, selectionSubmission: submissionId,
      continueSubmission: modelSettings.continueCurrent ? submissionId : "",
    });
    if (employee) await employee.runtime.applyGoalSelection?.(employee.id);
    if (before && applied?.modelProvider && applied.modelProvider !== before.current.modelProviderId) {
      objective = previous.displayObjective || previous.objective;
      tokenBudget ??= previous.tokenBudget ?? undefined;
    }
  }
  const result = await source.setGoal(threadId, { objective, status, tokenBudget });
  execution.rememberGoal?.(threadId, result.goal);
  if (goalRequest.transcript && hasObjective && submissionId) {
    const createdAt = new Date().toISOString();
    const message = { ...author, id: `goal:${submissionId}`, role: "user", text: "/goal " + objectiveText,
      submissionId, createdAt, serverTimestamp: true, source: "native-goal",
      blocks: [{ id: `goal:${submissionId}:text`, type: "markdown", text: "/goal " + objectiveText },
        ...attachments.map(file => ({ id: file.id, type: file.mimeType?.startsWith("image/") ? "image" : "file", source: file.url, file }))] };
    execution.recordMessage?.(threadId, message);
    publishSubmitted(publishThreadEvent, { ...author, threadId, submissionId, queueSubmissionId, messageId: message.id,
      text: message.text, attachments, createdAt });
    publishThreadEvent(threadId, { type: "sessions_changed", threadId });
  }
  return result;
}
