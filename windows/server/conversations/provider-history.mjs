import { readDirectHistory } from "./conversation-provider-handoff.mjs";
import { withModelFailures } from "../models/model-execution-records.mjs";
import { readPersistedThreadGoal, expandGoalObjective } from '../goals/thread-goal-objective.mjs';
import { latestAssistantReplyAtFromRollout } from "./rollout-summary.mjs";
import { providerSessions, qualifyModel } from "../models/provider-sessions.mjs";
import { latestRolloutFile } from "./rollout-file.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { conversationSourceRevision } from "./conversation-version-store.mjs";

async function hasLocalHistory(route) {
  const files = (route.historySegments || []).map(segment => segment.path);
  files.push(route.resumeInfo?.path);
  for (const file of files) {
    if (!file) continue;
    try {
      const stat = await fs.stat(file);
      if (stat.isFile() && stat.size > 0) return true;
    } catch (error) {
      // Temporary read failures do not establish deletion.
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") return true;
    }
  }
  return false;
}

// Local history and the already-loaded stores are sufficient for reads.
export function createProviderHistory({
  index, stateFile, historyFor, readyStores, providers, providerForThread, decorate,
}) {
  const {
    routes, routesLoaded, owner, nativeId, activeSegment, publicByNative, publicThreadIdForNative, childOwners,
  } = index;
  const history = {};
  const providerName = async providerId => {
    const configured = providers.providers?.().find(provider => provider.id === providerId)?.displayName;
    if (!stateFile || providerId === 'current' || path.basename(providerId) !== providerId) return configured || providerId;
    let file;
    try {
      file = await fs.open(path.join(path.dirname(stateFile), 'model-providers', providerId, 'codex-home', 'config.toml'));
      // The generated runtime keeps the display name before its auth command. Never execute that command.
      let section = false;
      for await (const line of file.readLines()) {
        if (line.startsWith('[model_providers.')) {
          section = line === `[model_providers.${providerId}]` || line === `[model_providers.${JSON.stringify(providerId)}]`;
          if (!section && line.endsWith('.auth]')) break;
        }
        if (section && line.startsWith('name = ')) return JSON.parse(line.slice(7));
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    finally { await file?.close().catch(() => {}); }
    return configured || providerId;
  };
  const storedRouteInfo = async (id, providerId) => {
    const route = routes[id];
    if (route?.resumeInfo?.path && route.resumeInfo.cwd) {
      return { ...route.resumeInfo, path: await latestRolloutFile(route.resumeInfo.path) };
    }
    const stored = await (await historyFor(providerId)).getSessionResumeInfo?.(nativeId(id), { readOnly: true });
    if (stored?.path && stored.cwd) return stored;
    const cwd = route?.summary?.cwd;
    if (!stateFile || !cwd || providerId === 'current' || path.basename(providerId) !== providerId) return null;
    const root = path.join(path.dirname(stateFile), 'model-providers', providerId, 'codex-home');
    const candidates = [];
    for (const name of ['sessions', 'archived_sessions']) {
      let entries;
      try {
        entries = await fs.readdir(path.join(root, name), { recursive: true, withFileTypes: true });
      } catch {}
      for (const entry of entries || []) {
        if (!entry.isFile() || !/\.jsonl(?:\.zst)?$/u.test(entry.name)
          || !entry.name.includes(nativeId(id))) continue;
        const file = path.join(entry.parentPath || entry.path, entry.name);
        try {
          const stat = await fs.stat(file);
          candidates.push({ file, modifiedAt: stat.mtimeMs });
        } catch {}
      }
    }
    const file = candidates.sort((left, right) => right.modifiedAt - left.modifiedAt)[0]?.file;
    if (!file) return null;
    return { path: file, cwd, model: route.activeModel || route.runtimeModel || route.summary.model || route.model || "",
      reasoningEffort: route.reasoningEffort || "", manualTitle: route.manualTitle || "", summary: route.summary };
  };

  const providerInfo = async (providerId, id) => {
    await routesLoaded;
    return (await historyFor(providerId)).getSessionResumeInfo(id, {
      readOnly: true, historyFile: routes[id]?.resumeInfo?.path,
    });
  };
  history.getRuntimeContextForProvider = async (providerId, id) => {
    const info = await providerInfo(providerId, id);
    return info?.path ? latestAssistantReplyAtFromRollout(info.path, 'latest') : {};
  };
  history.getSourceRevisionForProvider = async (providerId, id) => {
    const info = await providerInfo(providerId, id);
    if (info?.sourceRevision) return info.sourceRevision;
    return info?.path ? latestRolloutFile(info.path)
      .then(source => fs.stat(source))
      .then(conversationSourceRevision)
      .catch(() => null) : null;
  };
  history.getSourceRevision = async id => {
    await routesLoaded;
    return routes[id]?.historySegments ? (await historyInfo(id))?.sourceRevision : history.getSourceRevisionForProvider(owner(id), id);
  };
  history.listSessionsForProvider = async (providerId, ...args) => (await historyFor(providerId || "current")).listSessions(...args);
  // FEAT-001: history owns reads; obtaining a sender belongs only to explicit actions.
  const readHistory = async (providerId, threadId, source, options) =>
    (await historyFor(providerId)).findSession(threadId, source, options);
  const historyInfo = async (id, providerId, { ordinaryOnly = false } = {}) => {
    await routesLoaded;
    const route = routes[id];
    if (ordinaryOnly && (route?.historySegments || route?.unboundCopy || nativeId(id) !== id || publicThreadIdForNative(id) !== id)) return null;
    if (route?.historySegments)
      return readDirectHistory(readHistory, route.historySegments, activeSegment(id), 'all', { metadataOnly: true });
    return (await historyFor(providerId || owner(id))).getSessionResumeInfo(id, { readOnly: true, ordinaryOnly, historyFile: route?.resumeInfo?.path });
  };
  // Targeted directory lookups use the same provider route and validated header.
  history.getDirectoryHistoryInfo = async id => {
    const info = await historyInfo(id, undefined, { ordinaryOnly: true });
    return info ? decorate({ ...info, threadId: id, title: info.name }) : null;
  };
  history.getPanelHistoryInfo = historyInfo;
  history.getCopySource = async id => {
    const info = await historyInfo(id);
    if (info) return info;
    // A newly registered thread has a title and project before its first persisted message.
    const route = routes[id];
    return route?.summary?.cwd || (route?.summary && readyStores.get(owner(id))?.isFreshSession?.(id))
      ? { cwd: route.summary.cwd, name: route.manualTitle || route.summary.title, paths: [] } : null;
  };
  history.findSession = async (id, source, options = {}) => {
    await routesLoaded;
    let session;
    const records = providers.executionRecords?.list(id);
    const route = routes[id];
    const fresh = route?.summary && !route.resumeInfo && !route.historySegments &&
      (route.lastSuccessfulSettings === null || readyStores.get(owner(id))?.isFreshSession?.(nativeId(id)));
    const allowEmpty = fresh || records?.some(row => row.state === 'failed' && row.text !== undefined);
    // Failure placeholders still need the complete submission set to avoid resurrecting an old send.
    if (options.messageId && (fresh || records?.some(row => row.state === 'failed' && row.submissionId && !row.taskId))) {
      return history.findSession(id, source, { readOnly: options.readOnly });
    }
    const recent = !options.messageId && options.before === undefined && options.cursor === undefined && !options.beforeMessageId;
    try {
      session = routes[id]?.historySegments
        ? { ...routes[id].summary, ...await readDirectHistory(readHistory, routes[id].historySegments, activeSegment(id), source, options), threadId: id,
            ...(routes[id].summary?.title ? { title: routes[id].summary.title } : {}) }
        : await readHistory(owner(id), id, source, routes[id]?.resumeInfo?.path ? { ...options, historyFile: routes[id].resumeInfo.path } : options);
    } catch (error) {
      if (!recent || !allowEmpty
        || !/no persisted turns|not found|no rollout/i.test(error.message)) throw error;
    }
    if (!session && recent && allowEmpty)
      session = { ...route?.summary, threadId: id, messages: [], hasMore: false };
    return withModelFailures(decorate(session), records, { recent,
      switchModel: row => route?.switchNotices?.[row.submissionId]
        || ((route?.firstHandoff || route?.pendingProviderId) && row.modelProviderId === (route.pendingProviderId || owner(id)) ? route.model : "") });
  };
  const runtimeInfo = (id, providerId) => routes[id]?.historySegments
    ? storedRouteInfo(id, owner(id)) : historyInfo(id, providerId);

  const readSuccessfulSettings = async (id, info, providerId) => {
    const route = routes[id];
    let previous = providers.executionRecords?.lastSuccess(id) || route?.lastSuccessfulSettings;
    if (!previous && !Object.hasOwn(route || {}, 'lastSuccessfulSettings')) {
      previous = await latestAssistantReplyAtFromRollout(info?.paths || (info?.path ? [info.path] : []), true);
    }
    const successfulProvider = previous?.modelProviderId || (previous?.model?.includes('::') ? previous.model.split('::')[0] : providerId || owner(id));
    return previous ? { ...previous, modelProviderId: successfulProvider,
      model: qualifyModel(successfulProvider,previous.model),
      providerName: previous.providerName || await providerName(successfulProvider) } : null;
  };
  const rememberPreviousSettings = async id => {
    if (Object.hasOwn(routes[id] || {}, "lastSuccessfulSettings")) return;
    const previous = await readSuccessfulSettings(id, await historyInfo(id));
    routes[id] = { ...routes[id], providerId: owner(id), lastSuccessfulSettings: previous };
  };
  history.getRuntimeContext = async id => {
    await routesLoaded;
    const route = routes[id];
    const info = await runtimeInfo(id);
    if (route?.unboundCopy) return { model: '', reasoningEffort: '', lastSuccessfulSettings: null };
    const runtime = info?.path ? await latestAssistantReplyAtFromRollout(info.path, 'latest') : {};
    const successful = await readSuccessfulSettings(id, info);
    return { ...runtime, model: route?.model || qualifyModel(owner(id), runtime.model) || "",
      reasoningEffort: route?.reasoningEffort ?? runtime.reasoningEffort ?? '', lastSuccessfulSettings: successful };
  };
  history.getModelSelection = async (id, { modelProviderId } = {}) => {
    await routesLoaded;
    const route = routes[id];
    if (route?.unboundCopy) {
      const empty = { model: '', modelProviderId: '', reasoningEffort: '' };
      return { threadId:id, unboundCopy:true, current:empty, next:empty, lastSuccessfulSettings:null };
    }
    const info = await runtimeInfo(id, modelProviderId);
    const runtime = info?.path ? await latestAssistantReplyAtFromRollout(info.path, 'latest') : {};
    const current = { modelProviderId: owner(id),
      model: route?.activeModel || (route?.pendingProviderId ? route?.resumeInfo?.model : route?.runtimeModel || route?.model) || runtime?.model || info?.model || route?.summary?.model || '',
      reasoningEffort: (route?.pendingProviderId ? route?.resumeInfo?.reasoningEffort : route?.reasoningEffort) ?? runtime?.reasoningEffort ?? '' };
    const next = route?.pendingProviderId ? { modelProviderId: route.pendingProviderId, model: route.runtimeModel,
      reasoningEffort: route.reasoningEffort || '' } : current;
    return { threadId: id, current, next, lastSuccessfulSettings: await readSuccessfulSettings(id, info, modelProviderId) };
  };
  history.getGoal = async id => {
    await routesLoaded;
    const info = await runtimeInfo(id);
    if (!info?.path) return { goal: null };
    const home = info.path.split(/[/\\](?:sessions|archived_sessions)[/\\]/)[0];
    const root = path.join(home, 'attachments');
    const result = await readPersistedThreadGoal(nativeId(id), root);
    return { ...result, goal: await expandGoalObjective(result.goal, root) };
  };
  history.getPendingUserInput = async id => {
    await historyInfo(id);
    return readyStores.get(owner(id))?.getPendingUserInput?.(nativeId(id)) || null;
  };
  history.searchThreads = async (searchTerm, archived, signal) => {
    await routesLoaded;
    const sources = new Set(['current']);
    for (const route of Object.values(routes)) {
      if (route.providerId) sources.add(route.providerId);
      for (const segment of route.historySegments || []) if (segment.providerId) sources.add(segment.providerId);
    }
    const results = await Promise.allSettled([...sources].map(id =>
      providers.searchThreads(id, searchTerm, archived, signal)));
    const matches = new Set();
    let failed = 0;
    for (const result of results) {
      if (result.status === 'rejected') { failed++; continue; }
      for (const id of result.value) matches.add(publicByNative.get(id) || id);
    }
    // A local copy or a fork's inherited transcript may be outside the native search index.
    const term = searchTerm.toLowerCase();
    let copyReadFailed = false;
    for (const [id, route] of Object.entries(routes)) {
      if (matches.has(id) || (!route.unboundCopy && !route.summary?.forkedFromId)
        || Boolean(route.summary?.archived) !== Boolean(archived)) continue;
      signal?.throwIfAborted();
      try {
        const session = await history.findSession(id, 'all', { readOnly: true });
        if (!session) copyReadFailed = true;
        else if (session.messages.some(message => message.text?.toLowerCase().includes(term))) matches.add(id);
      } catch { copyReadFailed = true; }
    }
    if (copyReadFailed) failed++;
    return { matches, failed };
  };
  // Both the native index and the JSONL index enumerate physical segments.
  const publicSummary = session => {
    const id = publicThreadIdForNative(session.threadId);
    if (!id) return [];
    const parentThreadId = publicByNative.get(session.parentThreadId) || session.parentThreadId;
    const title = id !== session.threadId && routes[id]?.summary?.title;
    return [{ ...session, threadId: id, parentThreadId, ...(title && { title }) }];
  };
  history.nativeListId = nativeId;
  history.fallbackSummaries = rows => rows.flatMap(row => {
    if (!publicByNative.has(row.threadId)) return [row];
    return publicSummary({ ...row, latestMessageAt: row.updatedAt }).map(decorate);
  });
  history.listSessions = async (...args) => {
    await routesLoaded;
    const discovered = new Map();
    // Registrations made during the query are outside its coverage.
    const snapshot = new Map(Object.entries(routes));
    const ids = new Set(["current", ...Array.from(snapshot.keys(), owner)]);
    const listedProviders = new Set();
    const childConflicts = new Set();
    const parentOwners = new Map();
    const parentOwnerFor = async id => {
      if (!id) return null;
      if (parentOwners.has(id)) return parentOwners.get(id);
      let providerId = routes[id]?.providerId || await providerForThread(id);
      if (!providerId) {
        const info = await (await historyFor("current")).getSessionResumeInfo?.(nativeId(id), { readOnly: true }).catch(() => null);
        if (info?.path && info?.cwd) providerId = 'current';
      }
      parentOwners.set(id, providerId || null);
      return providerId || null;
    };
    const lists = [];
    for (const providerId of ids) {
      let listed;
      try {
        listed = await providerSessions(await historyFor(providerId), args);
        listedProviders.add(providerId);
      } catch (error) {
        console.warn(`[conversation-list] Using saved summaries for ${providerId}: ${error.message}`);
        continue;
      }
      const sessions = listed.flatMap(publicSummary);
      for (const session of sessions) if (session.nativeSubagent && !routes[session.threadId]) {
        const parentOwner = await parentOwnerFor(session.parentThreadId);
        const matchesParent = parentOwner === providerId || (parentOwner === 'current' && providerId !== 'current')
          || (!parentOwner && providerId === 'current');
        if (!matchesParent) continue;
        if (discovered.has(session.threadId) && discovered.get(session.threadId) !== providerId) childConflicts.add(session.threadId);
        else discovered.set(session.threadId, providerId);
      }
      lists.push({ providerId, sessions });
    }
    childOwners.clear();
    for (const [id,providerId] of discovered) if (!childConflicts.has(id)) childOwners.set(id,providerId);
    const visible = lists.map(({ providerId, sessions }) => sessions.filter((session) => owner(session.threadId) === providerId
      && (routes[session.threadId] || (session.nativeSubagent ? !childConflicts.has(session.threadId) && childOwners.get(session.threadId) === providerId : providerId === 'current')))
      .map(decorate));
    const result = visible.flat();
    const known = new Set(result.map((session) => session.threadId));
    const missing = new Map();
    const inScope = session => session && !known.has(session.threadId)
      && Boolean(session.archived) === Boolean(args[1])
      && (!args[0] || args[0] === "all" || session.source === args[0]);
    for (const [id, route] of snapshot) {
      if (!inScope(route.summary) || !listedProviders.has(owner(id))) continue;
      if (await hasLocalHistory(route)) continue;
      // A Windows rollout may already exist while its index entry is absent.
      if (process.platform === 'win32') {
        try {
          const store = await historyFor(owner(id));
          const info = await store.getSessionResumeInfo?.(nativeId(id), { readOnly: true });
          if (info?.path) continue;
        } catch {
          // A failed history read cannot establish deletion.
          continue;
        }
      }
      missing.set(id, route);
    }
    // Archiving can change a summary in place while file checks are pending.
    for (const [id, route] of missing) {
      if (!inScope(route.summary) || !listedProviders.has(owner(id))) missing.delete(id);
    }
    await index.removeMissingRoutes(missing);
    for (const route of Object.values(routes)) {
      if (inScope(route.summary)) result.push(decorate(route.summary));
    }
    const volumes = new Map();
    await Promise.all(result.map(async (session) => {
      const route = routes[session.threadId];
      const file = route?.resumeInfo?.path || route?.historySegments?.at(-1)?.path;
      if (!file) return;
      const latest = await latestRolloutFile(file, volumes);
      if (session.latestMessageAt && session.sourceRevision === await fs.stat(latest).then(conversationSourceRevision).catch(() => null)) return;
      const assistantAt = await latestAssistantReplyAtFromRollout(latest, false, false, true);
      if (assistantAt && Date.parse(assistantAt) > Date.parse(session.updatedAt || "")) session.updatedAt = assistantAt;
    }));
    return result.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  };

  return { history, storedRouteInfo, rememberPreviousSettings };
}
