import fs from "node:fs/promises";
import { startDirectHandoff } from "./conversation-provider-handoff.mjs";
import { setTransferredProvider } from "../models/provider-transfer.mjs";
import { isReasoningEffort } from "../models/reasoning-efforts.mjs";

export function createProviderModels({
  index, ready, save, providers, modelDefaults, storeFor, providerConfigured, storedRouteInfo, rememberPreviousSettings,
}) {
  const { routes, routesLoaded, owner, nativeId, activeSegment, mapNative } = index;
  const restored = new Set();
  const restoring = new Map();
  const activating = new Map();
  const switching = new Map();

  const waitForSwitch = async id => {
    await ready();
    if (switching.has(id)) await switching.get(id);
  };

  const requireConfigured = async providerId => {
    if (!await providerConfigured(providerId)) {
      throw Object.assign(new Error("所选配置缺少有效凭据，请在配置中更新后重试"), { statusCode: 503 });
    }
  };

  const ensureRestored = async (id) => {
    const route = routes[id];
    const key = `${owner(id)}:${id}`;
    if (route?.unboundCopy) throw Object.assign(new Error('请先选择模型并发送消息'), { statusCode: 409 });
    if (!route?.resumeInfo || restored.has(key)) return;
    if (route.pendingProviderId && !await providerConfigured(owner(id))) return;
    if (!restoring.has(key)) {
      const task = (async () => {
        const target = await storeFor(owner(id));
        const activeModel = (route.pendingProviderId ? route.activeModel || route.resumeInfo.model : route.runtimeModel)
          || route.activeModel || route.model || route.resumeInfo.model;
        const resolved = providers.resolveRoute({ model: activeModel, modelProviderId: owner(id), allowRetired: true });
        const info = providers.prepareResumeFile ? await providers.prepareResumeFile(owner(id), route.resumeInfo) : route.resumeInfo;
        await target.resumeProviderSession(id, { ...info, model: resolved.model || activeModel,
          modelProvider: owner(id) === 'current' ? undefined : owner(id), reasoningEffort: route.reasoningEffort });
        restored.add(key);
      })().finally(() => restoring.delete(key));
      restoring.set(key, task);
    }
    await restoring.get(key);
  };
  const continueOnProvider = async (id, route, submissionId = "") => {
    const previous = activeSegment(id);
    const source = await providerConfigured(previous.providerId) ? await storeFor(previous.providerId) : null;
    const target = await storeFor(route.pendingProviderId);
    const applied = {
      ...route, providerId: route.pendingProviderId, activeModel: route.runtimeModel,
      pendingProviderId: undefined, modelChange: undefined,
      ...(submissionId ? { switchNotices: { ...route.switchNotices, [submissionId]: route.model } } : {}),
    };
    if (source === target) {
      await target.updateModel?.(previous.threadId, route.runtimeModel, { reasoningEffort: route.reasoningEffort });
      routes[id] = applied;
      await save();
      await modelSwitchEvent(route.modelChange, 'applied');
      return;
    }
    const info = !source ? await storedRouteInfo(id, previous.providerId)
      : await source.getSessionResumeInfo(previous.threadId, { readOnly: true });
    const summary = { ...route.summary, ...info?.summary, threadId: id };
    const cwd = info?.cwd || summary.cwd;
    if (!cwd) throw Object.assign(new Error("找不到原对话项目，未切换配置"), { statusCode: 409 });
    previous.path = info?.path;
    if (source) await source.releaseSession(previous.threadId);
    await startDirectHandoff({
      previous,
      start: () => target.createSession(route.runtimeModel, cwd, {
        handoffFrom: id, persistEmptyThread: true, title: route.manualTitle || summary.title, reasoningEffort: route.reasoningEffort,
      }),
      discard: threadId => target.releaseSession(threadId),
      register: async (threadId, previousSegment) => {
        const before = routes[id];
        routes[id] = {
          ...applied, summary, resumeInfo: undefined, nativeThreadId: threadId,
          historySegments: [...(route.historySegments || []), previousSegment], firstHandoff: true,
        };
        try { await save(); } catch (error) { routes[id] = before; throw error; }
        mapNative(id, routes[id]);
      },
    });
    await modelSwitchEvent(route.modelChange, 'applied');
  };
  const modelSwitchEvent = (change, state) => change && providers.modelEvents?.record(change, state);
  const activatePending = async (id, submissionId = '') => {
    const route = routes[id];
    try { return await continueOnProvider(id, route, submissionId); }
    catch (error) { await modelSwitchEvent(route.modelChange, 'apply_failed'); throw error; }
  };

  const prepareTurn = async (id, submissionId) => {
    await providers.refreshShared?.();
    const route = routes[id];
    const selected = providers.resolveRoute({
      model: route?.model || "", modelProviderId: route?.pendingProviderId || owner(id),
    });
    await requireConfigured(selected.modelProviderId);
    await ensureRestored(id);
    await rememberPreviousSettings(id);
    if (!routes[id]?.pendingProviderId) return;
    if (!activating.has(id)) {
      const task = activatePending(id, submissionId).finally(() => activating.delete(id));
      activating.set(id, task);
    }
    await activating.get(id);
  };

  const updateModel = async (id, model, {
    reasoningEffort = "", allowRetired = false, continueSubmission = "", modelProviderId, modelChange, initialOnly = false, allowProviderSwitch = true, requireContinue = false, selectionSubmission = "", restorePrevious = false,
  } = {}) => {
    await ready();
    if (initialOnly && !routes[id]?.unboundCopy) return;
    if (switching.has(id) || activating.has(id)) throw Object.assign(new Error("正在切换模型，请稍候"), { statusCode: 409 });
    const task = (async () => {
      await providers.refreshShared?.().catch((error) => { if (model.includes('::')) throw error; });
      const target = providers.resolveRoute({ model, allowRetired, modelProviderId });
      const sourceProviderId = owner(id);
      if (!allowProviderSwitch && target.modelProviderId !== sourceProviderId)
        throw Object.assign(Error("任务对话须使用原渠道"), { statusCode: 409 });
      if (requireContinue && target.modelProviderId !== sourceProviderId && !routes[id]?.unboundCopy && !continueSubmission)
        throw Object.assign(Error("当前对话的配置已变化，请重新打开对话后确认切换"), { statusCode: 409 });
      if (!isReasoningEffort(reasoningEffort)) throw new Error("无效的思考等级");
      providers.assertChannelAvailable?.(target.modelProviderId);
      await requireConfigured(target.modelProviderId);
      if (routes[id]?.unboundCopy) {
        const route = routes[id], info = route.resumeInfo;
        const destination = await providers.prepareResumeFile(target.modelProviderId, info);
        await setTransferredProvider(destination.path, info.path, id, target.modelProviderId, id, { model: target.model, reasoningEffort });
        await (await storeFor(target.modelProviderId)).resumeProviderSession(id, { ...destination,
          model: target.model, modelProvider: target.modelProviderId === 'current' ? undefined : target.modelProviderId, reasoningEffort, strictPath: true });
        routes[id] = { ...route, unboundCopy: undefined, providerId: target.modelProviderId, model,
          activeModel: target.model, runtimeModel: target.model, reasoningEffort, selectionSubmission, resumeInfo: { ...destination, model: target.model } };
        await save();
        restored.add(`${target.modelProviderId}:${id}`);
        await fs.rm(info.path, { force: true });
        return { threadId: id, model, modelProvider: target.modelProviderId, reasoningEffort };
      }
      const sourceConfigured = await providerConfigured(sourceProviderId);
      const previousChange = routes[id]?.modelChange;
      if (!sourceConfigured && target.modelProviderId === sourceProviderId) {
        throw Object.assign(new Error("当前对话配置已移除，请选择其他配置的模型"), { statusCode: 409 });
      }
      const source = sourceConfigured ? await storeFor(sourceProviderId) : null;
      await rememberPreviousSettings(id);
      const runtimeModel = target.model || model;
      if (target.modelProviderId === sourceProviderId) {
        await ensureRestored(id);
        const result = await source.updateModel(nativeId(id), runtimeModel, { reasoningEffort });
        routes[id] = {
          ...routes[id], providerId: owner(id), pendingProviderId: undefined, modelChange: undefined,
          model, runtimeModel, activeModel: runtimeModel, selectionSubmission, ...(reasoningEffort || restorePrevious ? { reasoningEffort } : {}),
        };
        if (continueSubmission) routes[id].switchNotices = { ...routes[id].switchNotices, [continueSubmission]: model };
        await save();
        await modelSwitchEvent(previousChange, 'superseded');
        return { ...result, model, ...(continueSubmission ? { switched: true, modelProvider: sourceProviderId } : {}) };
      }
      const pending = { pendingProviderId: target.modelProviderId, model, runtimeModel, reasoningEffort, selectionSubmission };
      if (continueSubmission || restorePrevious || !sourceConfigured) {
        await continueOnProvider(id, { ...routes[id], ...pending, modelChange: undefined }, continueSubmission);
        await modelSwitchEvent(previousChange, 'superseded');
        return { threadId: id, model, modelProvider: target.modelProviderId, reasoningEffort, switched: true };
      }
      if (source?.isFreshSession?.(nativeId(id)) && !routes[id]?.historySegments) {
        const targetStore = await storeFor(target.modelProviderId);
        const created = await targetStore.createSession(runtimeModel, routes[id]?.summary?.cwd || "", { persistEmptyThread: true, reasoningEffort });
        await source.releaseSession?.(id);
        const { manualTitle, createdBy, creatorName, directoryProjectId } = routes[id] || {};
        if (manualTitle) await targetStore.renameSession(created.threadId, manualTitle);
        delete routes[id];
        routes[created.threadId] = { manualTitle, createdBy, creatorName, directoryProjectId, providerId: target.modelProviderId, model, runtimeModel, activeModel: runtimeModel, reasoningEffort, summary: created, lastSuccessfulSettings: null };
        await save();
        return { threadId: created.threadId, model, modelProvider: target.modelProviderId, reasoningEffort };
      }
      if (source) await ensureRestored(id);
      const info = source ? await source.getSessionResumeInfo(nativeId(id), { readOnly: Boolean(routes[id]?.historySegments) }) : await storedRouteInfo(id, sourceProviderId);
      const previousRoute = routes[id];
      routes[id] = {
        ...previousRoute, ...pending, providerId: owner(id),
        modelChange: modelChange && {
          ...modelChange, next: { model: target.model, modelProviderId: target.modelProviderId, reasoningEffort },
        },
        activeModel: previousRoute?.activeModel || info?.model || previousRoute?.runtimeModel || previousRoute?.model,
        manualTitle: previousRoute?.manualTitle || info?.manualTitle || "",
        summary: info?.summary ? { ...previousRoute?.summary, ...info.summary, threadId: id } : previousRoute?.summary,
      };
      try { await save(); } catch (error) { routes[id] = previousRoute; throw error; }
      await modelSwitchEvent(previousChange, 'superseded');
      return { threadId: id, model, modelProvider: target.modelProviderId, reasoningEffort };
    })();
    switching.set(id, task);
    try { return await task; } finally { switching.delete(id); }
  };

  const restoreFailedModel = async (id, confirmedUnaccepted) => {
    await routesLoaded;
    const route = routes[id];
    const records = providers.executionRecords;
    const submission = route?.selectionSubmission;
    if (!submission || (!records?.failedSubmission?.(id, submission) && !await confirmedUnaccepted?.(id, submission))) return;
    if (routes[id]?.selectionSubmission !== submission) return;
    const previous = records?.lastSuccess(id) || route.lastSuccessfulSettings;
    if (previous?.model) await updateModel(id, previous.model, {
      modelProviderId: previous.modelProviderId, reasoningEffort: previous.reasoningEffort || "",
      allowRetired: true, restorePrevious: true,
    });
  };
  const assertQueuedModel = async (id, settings) => {
    if (!settings?.model) return;
    await ready();
    if (routes[id]?.unboundCopy) return;
    const target = providers.resolveRoute({ model: settings.model, allowRetired: true });
    if (target.modelProviderId !== owner(id) || (routes[id]?.pendingProviderId && routes[id].pendingProviderId !== target.modelProviderId)) {
      throw Object.assign(Error("切换配置需要先退出等候队列模式，再点击发送"), { statusCode: 409, publicWorkError: true });
    }
  };
  const bindCopy = async id => {
    const defaults = await modelDefaults.read();
    if (!defaults.model) throw Object.assign(Error('请先为副本选择模型或配置默认模型'), {statusCode:409,publicWorkError:true});
    await updateModel(id, defaults.model, {modelProviderId:defaults.providerId, reasoningEffort:defaults.effort, initialOnly:true});
  };
  return { waitForSwitch, ensureRestored, prepareTurn, updateModel, bindCopy, restoreFailedModel, assertQueuedModel };
}
