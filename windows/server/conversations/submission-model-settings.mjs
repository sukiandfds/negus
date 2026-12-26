import { isReasoningEffort } from "../models/reasoning-efforts.mjs";

export function resolveModelSwitch(providers, { model, modelProviderId, reasoningEffort, allowRetired }) {
  if (!isReasoningEffort(reasoningEffort ?? "")) throw Object.assign(Error("无效的思考等级"), { statusCode: 400 });
  const route = providers.resolveRoute({ model, modelProviderId, allowRetired });
  providers.assertChannelAvailable?.(route.modelProviderId);
  return { model: route.model, modelProviderId: route.modelProviderId, reasoningEffort };
}

export async function applyPendingSwitch(providers, change, apply) {
  if (!change) return apply();
  let result;
  try {
    result = await apply();
  } catch (error) {
    await providers?.modelEvents?.record(change, "apply_failed");
    throw error;
  }
  await providers?.modelEvents?.record(change, "applied");
  return result;
}

// The caller rechecks the selected submission after the asynchronous confirmation.
export async function failedSelection(records, threadId, submission, confirmedUnaccepted) {
  if (!submission) return false;
  return records?.failedSubmission?.(threadId, submission) || confirmedUnaccepted?.(threadId, submission);
}

export function readSubmissionModelSettings(value) {
  if (value === undefined) return;
  if (!value || typeof value.model !== "string" || !value.model.trim() || value.model.length > 240
    || !isReasoningEffort(value.reasoningEffort)
    || (value.continueCurrent !== undefined && typeof value.continueCurrent !== "boolean")
    || (value.whenIdle !== undefined && typeof value.whenIdle !== "boolean")
    || (value.initialOnly !== undefined && typeof value.initialOnly !== "boolean")) {
    throw Object.assign(Error("模型或思考等级无效"), { statusCode: 400 });
  }
  return { model: value.model.trim(), reasoningEffort: value.reasoningEffort,
    ...(value.whenIdle === true && !value.continueCurrent && { whenIdle: true }),
    ...(value.continueCurrent === true && { continueCurrent: true }), ...(value.initialOnly === true && { initialOnly: true }) };
}

// Settings-only operations, direct submissions and queued submissions share the same update.
export async function updateConversationModel({ conversations, employee }, threadId, settings, options = {}) {
  const { model, reasoningEffort, modelProviderId } = settings;
  if (employee) {
    const { employee: selected, skipped } = await employee.runtime.updateModelSettings(employee.id,
      { model, modelProviderId, ...(reasoningEffort !== undefined && { reasoningEffort }) }, { modelChange: options.modelChange, selectionSubmission: options.selectionSubmission, initialOnly: options.initialOnly });
    if (skipped) return;
    return { model: selected.model || model, modelProvider: selected.modelProviderId || "current",
      reasoningEffort: selected.reasoningEffort || "" };
  }
  return conversations.updateModel(threadId, model, { modelProviderId,
    ...(reasoningEffort !== undefined && { reasoningEffort }), ...options });
}

export async function applySubmissionModel(context, threadId, settings, options) {
  const result = await updateConversationModel(context, threadId, settings, options);
  if (!result && settings.initialOnly) return;
  const target = result?.threadId || threadId;
  if (target !== threadId) throw Object.assign(Error("会话已变化，请重新打开后发送"), { statusCode: 409 });
  if (!context.employee && settings.reasoningEffort && result?.reasoningEffort !== settings.reasoningEffort) {
    await context.conversations.updateReasoningEffort(threadId, settings.reasoningEffort, { preserveSelection: true });
  }
  return result;
}
