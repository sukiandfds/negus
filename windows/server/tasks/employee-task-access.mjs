import path from 'node:path';
import { externalAccess } from '../external-assistant/access.mjs';

export function createEmployeeTaskAccess({ projectRoot, projectIdentity, modelProviders }) {
  const sourceActor = (providerId, model, sourceThreadId = '') => {
    const provider = modelProviders?.providers?.().find(entry => entry.id === providerId);
    const named = provider?.models?.find(entry => entry.model === model);
    return { id: sourceThreadId ? `assistant:${sourceThreadId}` : `assistant:${providerId || 'current'}:${model || 'default'}`,
      name: named?.displayName || model || 'Negus 助手' };
  };
  const authorizeExternal = externalAccess(projectRoot);
  const projectAt = cwd => {
    if (!cwd || !path.isAbsolute(cwd)) return;
    const matches = (projectIdentity.list?.() || []).filter(row => row.root && path.resolve(row.root) === path.resolve(cwd));
    const candidates = matches.length > 1 ? matches.filter(row => row.kind === "personal") : matches;
    if (candidates.length === 1) return candidates[0].projectId;
  };
  const employeeProject = id => id && projectIdentity.getForEmployee?.(id)?.projectId;
  const backgroundGrant = async (current, employee, route = {}) => {
    if (!current || current.cancelRequested) return;
    const project = current.workProjectId || current.source?.projectId;
    const external = current.source?.kind === 'assistant';
    const origin = external ? {
      actor: current.source.actor.id.replace(/^external:/, ''), credentialId: current.source.credentialId, projectId: project,
    } : null;
    if (origin && (!project || !await authorizeExternal.allows(origin))) return;
    const actor = employee?.name || sourceActor(route.modelProviderId || current.runtime.modelProviderId,
      route.model || current.runtime.model || current.model).name;
    const scopedProject = project || employeeProject(employee?.id) || projectAt(current.source?.cwd);
    return { actor, nativeTools: !external, projects: scopedProject ? [scopedProject] : [], upstream: origin,
      threadIds: [current.runtime.threadId].filter(Boolean), taskId: current.id };
  };
  return { sourceActor, projectAt, employeeProject, backgroundGrant };
}
