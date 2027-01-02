import { createModelDefaultsStore } from '../models/model-defaults-store.mjs';
import { withCopyHistory } from './conversation-copy.mjs';
import { backgroundTaskRoute } from '../tasks/model-policy.mjs';
import { isReasoningEffort } from '../models/reasoning-efforts.mjs';
import { latestAssistantReplyAtFromRollout } from "./rollout-summary.mjs";
import { migrateCopies, qualifyModel } from "../models/provider-sessions.mjs";
import { latestRolloutFile } from "./rollout-file.mjs";
import { removeTransferredThread, setTransferredProvider } from "../models/provider-transfer.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readJsonFile, createJsonWriter } from "../persistence/json-file.mjs";
import { createProviderHistory } from "./provider-history.mjs";
import { createProviderModels } from "./provider-models.mjs";
import { createProviderMessaging } from "./provider-messaging.mjs";
import { missingPersistedThread } from "./native-resume.mjs";

// Ordinary project conversations only. Employee runtimes keep their own bindings.
export const createProviderConversationStore = ({ current, providers, createStore, historyFor = async () => current, stateFile, providerForThread = () => null }) => {
  const stores = new Map([["current", Promise.resolve(current)]]);
  const readyStores = new Map([["current", current]]);
  const routes = Object.create(null);
  const publicByNative = new Map();
  const nativeId = id => routes[id]?.nativeThreadId || id;
  const activeSegment = id => ({ threadId: nativeId(id), providerId: owner(id), path: routes[id]?.resumeInfo?.path });
  const mapNative = (id, route) => {
    for (const segment of route.historySegments || []) publicByNative.set(segment.threadId, id);
    if (route.nativeThreadId) publicByNative.set(route.nativeThreadId, id);
  };
  const { persist: save } = createJsonWriter(stateFile, () => routes, {space:0, trailingNewline:false});
  const routesLoaded = readJsonFile(stateFile, {}).then((stored) => {
    if (stored && typeof stored === "object") Object.assign(routes, stored);
    for (const [id, route] of Object.entries(routes)) mapNative(id, route);
  });
  let preparation;
  const ready = () => preparation ||= routesLoaded.then(async () => {
    await providers.refreshShared?.().catch(() => {});
    if (migrateCopies(routes,providers)) await save();
  });
  const storeFor = (providerId) => {
    if (!stores.has(providerId)) {
      const pending = providers.getClient({ modelProviderId: providerId }).then(async (client) =>
        client === await providers.getClient({ modelProviderId: 'current' }) ? current : createStore(client, providerId));
      stores.set(providerId, pending);
      void pending.then(store => readyStores.set(providerId, store), () => {});
      void pending.catch(() => stores.delete(providerId));
    }
    return stores.get(providerId);
  };
  const childOwners = new Map();
  const owner = (id) => routes[id]?.providerId || providerForThread(id) || childOwners.get(id) || "current";
  const providerConfigured = async (providerId) => providers.channelAvailability?.(providerId)?.available !== false &&
    (providerId === 'current' || !providers.isProviderConfigured || await providers.isProviderConfigured(providerId).catch(() => false));

  const decorate = session => {
    if (!session) return session;
    const route = routes[session.threadId];
    const notices = route?.switchNotices;
    const messages = session.messages && notices && session.messages.map(message => {
      const notice = message.role === "user" && (notices[message.submissionId] || notices[message.protocolTurnId || message.turnId]);
      return notice ? { ...message, modelSwitch: notice } : message;
    });
    return {
      ...session, ...(messages && { messages }),
      ...(route?.summary?.forkedFromId && { forkedFromId: route.summary.forkedFromId }),
      ...(route?.unboundCopy && { unboundCopy: true, archived: !!route.summary?.archived }),
      ...(route?.directoryProjectId && { directoryProjectId: route.directoryProjectId }),
      createdBy: route?.createdBy || session.createdBy,
      creatorName: route?.creatorName || session.creatorName,
      ...(route?.manualTitle && { title: route.manualTitle }),
      ...(route?.explicitInitialModel && { explicitInitialModel: true }),
      model: route?.model || session.model || "",
      modelProviderId: route?.pendingProviderId || owner(session.threadId),
      reasoningEffort: route?.reasoningEffort || session.reasoningEffort || "",
    };
  };
  const publicResult = (id, result) => result?.threadId ? decorate({ ...result, threadId: id }) : result;

  const publicThreadIdForNative = id => {
    const publicId = publicByNative.get(id);
    return !publicId ? id : nativeId(publicId) === id ? publicId : null;
  };
  const removeMissingRoutes = async missing => {
    const removed = new Set();
    for (const [id, route] of missing) {
      if (routes[id] !== route || readyStores.get(owner(id))?.isFreshSession?.(nativeId(id))) continue;
      delete routes[id];
      removed.add(id);
    }
    if (!removed.size) return;
    for (const [native, id] of publicByNative) {
      if (removed.has(id)) publicByNative.delete(native);
    }
    await save();
  };
  const index = {
    removeMissingRoutes,
    routes, routesLoaded, owner, nativeId, activeSegment, publicByNative, publicThreadIdForNative, mapNative, childOwners,
  };
  const { history, storedRouteInfo, rememberPreviousSettings } = createProviderHistory({
    index, stateFile, historyFor, readyStores, providers, providerForThread, decorate,
  });
  const models = createProviderModels({
    modelDefaults: stateFile && createModelDefaultsStore(path.join(path.dirname(stateFile), 'model-defaults.json')),
    index, ready, save, providers, storeFor, providerConfigured, storedRouteInfo, rememberPreviousSettings,
  });
  const service = {
    ...history, ...createProviderMessaging({ index, models, providers, ready, save, storeFor, publicResult }),
    publicThreadIdForNative, updateModel: models.updateModel,
    restoreFailedModel: models.restoreFailedModel, assertQueuedModel: models.assertQueuedModel,
    async applyInitialTopicTitle(id) {
      await routesLoaded;
      const title = await readyStores.get(owner(id))?.applyInitialTopicTitle?.(nativeId(id));
      if (title && routes[id]?.summary && !routes[id].manualTitle) {
        routes[id].summary.title = title;
        await save();
      }
    },
  };
  service.publicProtocolMessage = event => {
    const id = event?.params?.threadId;
    const publicId = service.publicThreadIdForNative(id);
    return publicId === id ? event : publicId
      ? { ...event, params: { ...event.params, threadId: publicId } } : null;
  };
  service.taskModelSettings = id => {
    const route = routes[id];
    if (!route?.selectionSubmission && !route?.historySegments && !route?.switchNotices && !route?.pendingProviderId) return;
    return { model: route.model, modelProviderId: route.pendingProviderId || owner(id), reasoningEffort: route.reasoningEffort || "" };
  };
  service.taskMetadata = id => ({
    archived: Boolean(routes[id]?.summary?.archived),
    ...(routes[id]?.manualTitle && {title:routes[id].manualTitle}),
  });
  service.recordedSegment = async id => {
    await routesLoaded;
    if (routes[id]) return activeSegment(id);
  };
  service.getRecordedProviderForThread = async id => { await routesLoaded; return routes[id]?.providerId || null; };
  service.getVerifiedProviderForThread = async id => {
    await ready();
    if (routes[id]?.providerId) return routes[id].providerId;
    const info = await current.getSessionResumeInfo(id, { readOnly: true }).catch(() => null);
    return info?.path && info?.cwd ? 'current' : null;
  };
  service.getSessionResumeInfo = async (id, options = { readOnly: true }) => {
    await ready();
    return (await storeFor(owner(id))).getSessionResumeInfo(nativeId(id), { ...options, historyFile: routes[id]?.resumeInfo?.path });
  };
  service.findSessionForProvider = async (providerId, ...args) => (await storeFor(providerId)).findSession(...args);

  // A copy has local history but no native thread until the first model selection.
  async function updateCopy(id, patch) {
    const previous = routes[id];
    const summary = { ...previous.summary, ...patch };
    const next = { ...previous, summary, manualTitle: summary.title };
    routes[id] = next;
    try {
      await save();
      return decorate(summary);
    } catch (error) {
      if (routes[id] === next) routes[id] = previous;
      throw error;
    }
  }

  service.renameSession = async (id, title) => {
    await models.waitForSwitch(id);
    if (routes[id]?.unboundCopy) return updateCopy(id, { title });
    await models.ensureRestored(id);
    const result = await (await storeFor(owner(id))).renameSession(nativeId(id), title);
    routes[id] = {
      ...routes[id], providerId: owner(id), manualTitle: title,
      summary: { ...routes[id]?.summary, ...result, threadId: id, title },
    };
    await save();
    return publicResult(id, result);
  };

  service.updateReasoningEffort = async (id, reasoningEffort, { preserveSelection = false } = {}) => {
    await models.waitForSwitch(id);
    await models.ensureRestored(id);
    const route = routes[id];
    if (route?.pendingProviderId) {
      route.reasoningEffort = reasoningEffort;
      if (!preserveSelection) route.selectionSubmission = "";
      await save();
      return { model: route.model, modelProvider: route.pendingProviderId, reasoningEffort };
    }
    const source = await storeFor(owner(id));
    await rememberPreviousSettings(id);
    const result = await source.updateReasoningEffort(nativeId(id), reasoningEffort);
    routes[id].reasoningEffort = reasoningEffort;
    if (!preserveSelection) routes[id].selectionSubmission = "";
    await save();
    return publicResult(id, result);
  };

  for (const method of [
    "getThreadStatus", "interrupt", "revertSession", "compactContext", "reviewSession",
    "setGoal", "clearGoal", "respondToUserInput",
  ]) {
    service[method] = async (id, ...args) => {
      await models.waitForSwitch(id);
      if (method !== "getThreadStatus") await models.ensureRestored(id);
      const source = await storeFor(owner(id));
      return publicResult(id, await source[method](nativeId(id), ...args));
    };
  }
  for (const [method, archived] of [["archiveSession", true], ["unarchiveSession", false]]) {
    service[method] = async (id) => {
      await models.waitForSwitch(id);
      if (routes[id]?.unboundCopy) return updateCopy(id, { archived });
      await models.ensureRestored(id);
      try {
        const result = await (await storeFor(owner(id)))[method](nativeId(id));
        if (routes[id]?.summary) {
          routes[id].summary.archived = archived;
          if (routes[id].resumeInfo) routes[id].resumeInfo = await (await storeFor(owner(id))).getSessionResumeInfo(id);
          await save();
        }
        return publicResult(id, result);
      } catch (error) {
        if (!missingPersistedThread(error) || !routes[id]?.summary) throw error;
        routes[id].summary.archived = archived;
        await save();
        return decorate(routes[id].summary);
      }
    };
  }

  service.listModels = async () => providers.listModels(await current.listModels());
  // FEAT-001: new chats and forks share registration; native start/fork stay distinct.
  const registerSession = service.registerSession = async (session, providerId, model, metadata = {}, expectedRoute) => {
    await ready();
    if (expectedRoute !== undefined && JSON.stringify(routes[session.threadId] || null) !== expectedRoute)
      throw Object.assign(Error('对话登记已变化，未覆盖'), { statusCode: 409 });
    routes[session.threadId] = { providerId, model, createdBy: 'user', summary: session, ...metadata };
    await save();
    return decorate(session);
  };
  // Repair a known assistant-created thread in the live store, never by rewriting its state file externally.
  service.registerExistingBackground = async ({ threadId, providerId, expectedProviderId = null }) => {
    await ready();
    const previous = routes[threadId];
    const before = JSON.stringify(previous || null);
    if (!threadId || !providerId || (previous?.providerId || null) !== expectedProviderId
      || (previous?.providerId && !['current', providerId].includes(previous.providerId)) || previous?.pendingProviderId)
      throw Object.assign(Error('对话供应商已变化，未修改登记'), { statusCode: 409 });
    const info = await (await storeFor(providerId)).getSessionResumeInfo(threadId, { readOnly: true });
    if (!info?.path || !info.cwd || info.summary?.threadId !== threadId || info.summary?.nativeSubagent)
      throw Object.assign(Error('无法核实已有独立对话'), { statusCode: 409 });
    const settings = await latestAssistantReplyAtFromRollout(info.path, 'latest');
    const model = settings?.model || info.model;
    if (!model) throw Object.assign(Error('对话设置不可核实'), { statusCode: 409 });
    return registerSession(info.summary, providerId, qualifyModel(providerId,model),
      { ...previous, providerId, model: qualifyModel(providerId,model),
        summary: info.summary, resumeInfo: info, createdBy: 'assistant', reasoningEffort: settings?.reasoningEffort ?? info.reasoningEffort ?? previous?.reasoningEffort ?? '' }, before);
  };
  service.createSession = async (model = "", cwd = "", modelProviderId = "", options = {}) => {
    await ready();
    await providers.refreshShared?.().catch((error) => { if (model.includes('::')) throw error; });
    const hasExplicitRoute = Boolean(String(model ?? '').trim() || String(modelProviderId ?? '').trim());
    const route = !hasExplicitRoute
      ? await backgroundTaskRoute(providers)
      : providers.resolveRoute({ model, modelProviderId });
    providers.assertChannelAvailable?.(route.modelProviderId);
    const effectiveModel = route.model || model;
    const sessionOptions = route.reasoningEffort && !options.reasoningEffort
      ? { ...options, reasoningEffort: route.reasoningEffort } : options;
    const session = await (await storeFor(route.modelProviderId)).createSession(effectiveModel, cwd, sessionOptions);
    return registerSession(session, route.modelProviderId,
      qualifyModel(route.modelProviderId,effectiveModel),
      {
        ...(options.title && { manualTitle:options.title }),
        ...(hasExplicitRoute && !options.managed && { explicitInitialModel: true }),
        ...(options.directoryProjectId && { directoryProjectId: options.directoryProjectId }),
        createdBy: options.createdBy === 'assistant' ? 'assistant' : 'user', creatorName:options.creatorName, lastSuccessfulSettings: null,
        ...(sessionOptions.reasoningEffort ? { reasoningEffort: sessionOptions.reasoningEffort } : {}) });
  };
  service.forkSession = async (id, lastTurnId, metadata) => {
    await ready();
    const providerId = owner(id);
    const result = await (await storeFor(providerId)).forkSession(nativeId(id), lastTurnId);
    // A pending provider selection belongs to the parent, not the native fork.
    const model = result.model || routes[id]?.activeModel
      || (routes[id]?.pendingProviderId ? routes[id]?.resumeInfo?.model : routes[id]?.model) || '';
    return registerSession({ ...result, forkedFromId: id }, providerId,
      qualifyModel(providerId,model), { directoryProjectId: routes[id]?.directoryProjectId, ...metadata });
  };
  service.createReadOnlyCopy = async (id, info, metadata) => {
    const dir = path.join(path.dirname(stateFile), 'conversation-copies');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, path.basename(info.path));
    await fs.copyFile(info.path, file, fs.constants.COPYFILE_EXCL);
    try {
      const session = await registerSession({ threadId: id, title: info.summary.title, cwd: info.cwd,
        source: 'codex', archived: false, updatedAt: new Date().toISOString(), ...metadata }, 'current', '',
        { ...metadata, unboundCopy: true, manualTitle: info.summary.title, lastSuccessfulSettings: null, resumeInfo: { ...info, path: file } });
      return { session };
    } catch (error) { await fs.rm(file, { force: true }); throw error; }
  };
  const createFromProvider = async (id, model, { reasoningEffort = "", createdBy, creatorName } = {}, joinedHistory) => {
    await routesLoaded;
    if (!joinedHistory && routes[id]?.historySegments) {
      const info = await service.getCopySource(id);
      return withCopyHistory(info, info.cwd, (threadId, copy) =>
        createFromProvider(id, model, { reasoningEffort, createdBy, creatorName }, { ...copy, threadId }));
    }
    await ready();
    if (!isReasoningEffort(reasoningEffort)) throw new Error("无效的思考等级");
    const target = providers.resolveRoute({ model });
    if (!await providerConfigured(target.modelProviderId)) throw new Error('配置 Key 尚未配置');
    const sourceProviderId = owner(id);
    let info = joinedHistory;
    if (!info && await providerConfigured(sourceProviderId)) {
      const source = await storeFor(sourceProviderId);
      info = await source.getSessionResumeInfo(nativeId(id), { readOnly: true, historyFile: routes[id]?.resumeInfo?.path }).catch(() => null);
      if (info?.path) info = { ...info, path: await latestRolloutFile(info.path) };
    }
    info ||= await storedRouteInfo(id, sourceProviderId);
    if (!info?.path) throw Object.assign(new Error("找不到原对话记录，未创建新对话"), { statusCode: 409 });
    const threadId = randomUUID();
    const sourceTitle = routes[id]?.manualTitle || info.summary?.title || routes[id]?.summary?.title || "对话";
    const title = `${sourceTitle} · ${target.provider?.displayName || target.modelProviderId}`;
    let targetStore = null;
    let destination = null;
    try {
      targetStore = await storeFor(target.modelProviderId);
      destination = providers.prepareResumeFile
        ? await providers.prepareResumeFile(target.modelProviderId, info, new Set(), { threadId })
        : info;
      const effectiveModel = target.model || model;
      await setTransferredProvider(destination.path, info.path, joinedHistory?.threadId || id, target.modelProviderId, threadId, {
        model: effectiveModel, reasoningEffort,
      });
      await targetStore.resumeProviderSession(threadId, {
        ...destination, cwd: info.cwd, model: effectiveModel,
        modelProvider: target.modelProviderId === 'current' ? undefined : target.modelProviderId,
        reasoningEffort,
      });
      const applied = await targetStore.updateModel(threadId, effectiveModel, { reasoningEffort });
      if (reasoningEffort && applied?.reasoningEffort !== reasoningEffort) await targetStore.updateReasoningEffort(threadId, reasoningEffort);
      const registeredModel = qualifyModel(target.modelProviderId,effectiveModel);
      const session = await registerSession({
        ...info.summary, threadId, title, cwd: info.cwd, source: "codex", archived: false,
        updatedAt: new Date().toISOString(), model: effectiveModel, forkedFromId: id,
      }, target.modelProviderId, registeredModel,
      { createdBy: createdBy === "assistant" ? "assistant" : "user", creatorName, manualTitle: title, reasoningEffort,
        lastSuccessfulSettings: (await service.getRuntimeContext(id)).lastSuccessfulSettings, activeModel: effectiveModel, runtimeModel: effectiveModel,
        crossProviderCopyFrom: id, directoryProjectId: routes[id]?.directoryProjectId,
        resumeInfo: { ...destination, model: effectiveModel, reasoningEffort } });
      return { session, sourceThreadId: id, model: session.model || registeredModel, modelProvider: target.modelProviderId, reasoningEffort };
    } catch (error) {
      await targetStore?.releaseSession?.(threadId).catch(() => {});
      if (destination?.path && path.resolve(destination.path) !== path.resolve(info.path)) {
        await removeTransferredThread(destination.path, threadId).catch(() => {});
        const generated = destination.generatedPaths?.length ? destination.generatedPaths : [destination.path];
        await Promise.all(generated.map(file => fs.rm(file, { force: true }).catch(() => {})));
      }
      if (routes[threadId]) {
        delete routes[threadId];
        await save().catch(() => {});
      }
      throw error;
    }
  };
  service.createFromProvider = createFromProvider;
  service.close = () => { for (const store of stores.values()) void store.then((value) => value.close()).catch(() => {}); };
  service.enableDeletion = async (projectRoot, { sessionRoots } = {}) => {
    const { deletionStore } = await import('./session-deletion.mjs');
    const store = await deletionStore({ projectRoot, sessionRoots, providers, routes, ready, save, owner, nativeId, publicByNative, models, readyStores });
    service.isDeleted = store.isDeleted;
    return store;
  };
  return service;
};
