export function qualifyModel(id, model) {
  return id !== 'current' && model && !model.includes('::') ? `${id}::${model}` : model;
}

// Align saved copies from older releases with the model selected at copy time.
export function migrateCopies(routes, providers) {
  let changed = false;
  for (const [id, route] of Object.entries(routes)) {
    const copied = (Boolean(route?.crossProviderCopyFrom) && route.crossProviderCopyFrom === route?.summary?.forkedFromId)
      || (route?.summary?.forkedFromId && route?.resumeInfo?.summary?.threadId
        && route.resumeInfo.summary.threadId !== id);
    if (!copied || !route.model) continue;
    const [providerId, targetModel] = route.model.includes('::')
      ? route.model.split('::') : ['current', route.model];
    let resolved;
    try {
      resolved = providers.resolveRoute({ model: route.model, modelProviderId: providerId, allowRetired: true });
    } catch {
      continue;
    }
    if (resolved.modelProviderId !== route.providerId || resolved.model !== targetModel) continue;
    const reasoningEffort = route.reasoningEffort ?? route.resumeInfo?.reasoningEffort ?? "";
    const stale = route.runtimeModel !== targetModel || route.activeModel !== targetModel
      || route.resumeInfo?.model !== targetModel || route.resumeInfo?.reasoningEffort !== reasoningEffort;
    if (!stale) continue;
    routes[id] = {
      ...route, runtimeModel: targetModel, activeModel: targetModel, reasoningEffort,
      resumeInfo: route.resumeInfo ? {
        ...route.resumeInfo, model: targetModel, reasoningEffort,
        summary: { ...route.resumeInfo.summary, threadId: id, model: targetModel },
      } : route.resumeInfo,
    };
    changed = true;
  }
  return changed;
}

// Native children can be absent from the ordinary thread index.
export async function providerSessions(store, args) {
  const [live, native] = await Promise.all([
    store.listSessions(...args),
    store.listNativeSubagents?.(args[1]).catch(() => []) || [],
  ]);
  const children = new Map(native.map(session => [session.threadId, session]));
  const listed = live.map(session => {
    const indexed = children.get(session.threadId);
    if (!indexed) return session;
    children.delete(session.threadId);
    return { ...session, nativeSubagent:indexed.nativeSubagent === true,
      parentThreadId:indexed.parentThreadId || session.parentThreadId || null };
  });
  return [...listed,...children.values()];
}
