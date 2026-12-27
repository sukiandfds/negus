import path from 'node:path';

const ordinaryActor = threadId => ({ id: `assistant:${threadId}`, name: 'Negus 助手' });

// Older ordinary dispatches stored a model label. Project the verified source
// onto the read view only, retaining the ledger and every other actor identity.
export function taskSourceActor(source) {
  if (source?.kind === 'conversation' && source.threadId && source.actor?.id === `assistant:${source.threadId}`) {
    return { ...source.actor, ...ordinaryActor(source.threadId) };
  }
  return source?.actor;
}

export function createEmployeeTaskAccess({ projectRoot, projectIdentity, modelProviders }) {
  const sourceActor = (providerId, model, sourceThreadId = '') => {
    if (sourceThreadId) return ordinaryActor(sourceThreadId);
    const provider = modelProviders?.providers?.().find(entry => entry.id === providerId);
    const named = provider?.models?.find(entry => entry.model === model);
    return { id: `assistant:${providerId || 'current'}:${model || 'default'}`,
      name: named?.displayName || model || 'Negus 助手' };
  };
  const projectAt = cwd => {
    if (!cwd || !path.isAbsolute(cwd)) return;
    const matches = (projectIdentity.list?.() || []).filter(row => row.root && path.resolve(row.root) === path.resolve(cwd));
    const candidates = matches.length > 1 ? matches.filter(row => row.kind === "personal") : matches;
    if (candidates.length === 1) return candidates[0].projectId;
  };
  const employeeProject = id => id && projectIdentity.getForEmployee?.(id)?.projectId;
  const backgroundGrant = async (current, employee, route = {}) => {
    if (!current || current.cancelRequested) return;
    const external = current.source?.kind === 'assistant';
    const actor = employee?.name || sourceActor(route.modelProviderId || current.runtime.modelProviderId,
      route.model || current.runtime.model || current.model).name;
    return { actor, nativeTools: !external,
      threadIds: [current.runtime.threadId].filter(Boolean), taskId: current.id };
  };
  return { sourceActor, projectAt, employeeProject, backgroundGrant };
}
