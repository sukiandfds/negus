import { latestAssistantReplyAtFromRollout } from '../conversations/rollout-summary.mjs';
import { CURRENT_MODEL_PROVIDER_ID } from '../models/model-provider-config.mjs';
import { qualifyModel } from '../models/provider-sessions.mjs';

export const nativeThreadId = employee => employee.runtimeThreadIds?.at(-1) || employee.mainThreadId;

// Read the stored route before the provider catalog has been refreshed at startup.
export const routeForEmployee = profile => ({
  modelProviderId: String(profile?.modelProviderId || CURRENT_MODEL_PROVIDER_ID).trim().slice(0,80),
  model: String(profile?.model || '').trim().slice(0,120),
});

const settings = profile => ({ ...routeForEmployee(profile), reasoningEffort: profile.reasoningEffort || '' });
const displayModel = profile => profile.modelProviderId?.startsWith('ccswitch_')
  ? qualifyModel(profile.modelProviderId,profile.model) : profile.model;

export async function employeeSelection(saved, records, readHistory) {
  const current = settings(saved);
  const recorded = records?.lastSuccess(saved.mainThreadId);
  const history = (!recorded || !current.model) && saved.mainThreadId &&
    await readHistory?.(current.modelProviderId, nativeThreadId(saved), 'all', {metadataOnly:true});
  const last = recorded || history && await latestAssistantReplyAtFromRollout(history.paths || [history.path], true);
  if (!current.model && history?.path) {
    const persisted = await latestAssistantReplyAtFromRollout(history.path, 'latest');
    current.model = persisted?.model || '';
    current.reasoningEffort ||= persisted?.reasoningEffort || '';
  }
  return { threadId:saved.mainThreadId, current, next:saved.pendingModelSettings ? settings(saved.pendingModelSettings) : current,
    lastSuccessfulSettings:last ? { ...last, modelProviderId:last.modelProviderId || current.modelProviderId } : null };
}

export function employeeContext(saved, runtime, selection) {
  const profile = saved.pendingModelSettings || saved;
  const last = selection?.lastSuccessfulSettings;
  const sameModel = runtime?.model === profile.model && profile.modelProviderId === saved.modelProviderId;
  return {
    model: displayModel(profile) || '',
    modelProvider: profile.modelProviderId || CURRENT_MODEL_PROVIDER_ID,
    reasoningEffort: profile.reasoningEffort || '',
    ...(selection && { lastSuccessfulSettings:last && { ...last, model:displayModel(last) } }),
    ...(runtime?.usage && sameModel && { usage:runtime.usage }),
  };
}
