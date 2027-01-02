import { hasModelOutput, finalModelError, modelFailure } from "../models/model-execution-records.mjs";

export function createProviderMessaging({ index, models, providers, ready, save, storeFor, publicResult }) {
  const { routes, routesLoaded, owner, nativeId } = index;
  const handleProtocolMessage = async ({ method, params = {} } = {}, execution) => {
    const id = params.threadId;
    const finalError = finalModelError(method, params);
    const output = hasModelOutput(method, params);
    if (!output && method !== "turn/started" && method !== "turn/completed" && !finalError) return;
    const turnId = params.turn?.id || params.turnId || params.item?.turnId;
    const current = routes[id];
    if (method === "turn/started" && current && !current.attemptSettings && execution?.canStartGoalTurn(id, turnId)) {
      const previous = current.pendingProviderId ? providers.executionRecords?.lastSuccess(id) : null;
      providers.executionRecords?.startGoalTurn?.(id, turnId, {
        modelProviderId: owner(id),
        model: current.activeModel || (current.pendingProviderId ? previous?.model : current.runtimeModel || current.model),
        reasoningEffort: previous?.reasoningEffort ?? current.reasoningEffort,
      });
    }
    const goalSettings = output && !current?.attemptSettings && providers.executionRecords?.recordOutput?.(id, turnId);
    if (finalError) providers.executionRecords?.terminal(params.threadId, turnId, params.error, { failed: true });
    if (method === "turn/completed") providers.executionRecords?.terminal(params.threadId, turnId,
      params.turn?.error, {
        failed: params.turn?.status === 'failed' || Boolean(params.turn?.error) && params.turn?.status !== 'interrupted',
      });
    if (goalSettings && current) {
      current.lastSuccessfulSettings = goalSettings;
      return save();
    }
    await ready();
    const route = routes[params.threadId];
    if (!route?.attemptSettings) return;
    if (method === "turn/started") {
      route.attemptSettings.turnId = turnId;
    } else if (turnId && turnId === route.attemptSettings.turnId) {
      if (output && !route.attemptSettings.recorded) {
        const { turnId, ...settings } = route.attemptSettings;
        route.lastSuccessfulSettings = settings;
        providers.executionRecords?.rememberSuccess(params.threadId, settings);
        if (method !== 'turn/completed') providers.executionRecords?.markOutput?.(id, turnId);
        route.attemptSettings.recorded = true;
        if (method !== "turn/completed") return save();
      }
      if (method !== "turn/completed" && !finalError) return;
      delete route.attemptSettings;
      await save();
    }
  };
  const assertSendAvailable = async (id, { modelSettings, active = false, sending = false } = {}) => {
    await routesLoaded;
    if (routes[id]?.unboundCopy && !modelSettings?.model) {
      if (!sending) return;
      await models.bindCopy(id);
    }
    await providers.refreshShared?.().catch(() => {});
    const route = routes[id];
    const providerId = !active && modelSettings?.model
      ? providers.resolveRoute({ model: modelSettings.model, allowRetired: true }).modelProviderId
      : (!active && route?.pendingProviderId) || owner(id);
    return providers.assertChannelAvailable?.(providerId);
  };

  const turnSettings = async (source, id, attempted) => {
    const runtime = await source.getRuntimeContext(nativeId(id));
    const route = routes[id];
    const modelProviderId = route.pendingProviderId || owner(id);
    const provider = providers.providers?.().find(provider => provider.id === modelProviderId);
    route.attemptSettings = {
      model: route.model || runtime.model,
      reasoningEffort: route.reasoningEffort ?? runtime.reasoningEffort ?? "",
      providerName: provider?.displayName || route.lastSuccessfulSettings?.providerName || owner(id),
      modelProviderId,
    };
    const resolved = providers.resolveRoute({ model: route.attemptSettings.model, allowRetired: true, modelProviderId });
    attempted.reasoningEffort = route.attemptSettings.reasoningEffort;
    attempted.model = resolved.model || route.attemptSettings.model;
    if (attempted.model !== route.attemptSettings.model && resolved.modelProviderId === owner(id)) {
      route.runtimeModel = attempted.model;
      route.activeModel = attempted.model;
    }
    const settings = {
      model: attempted.model, reasoningEffort: route.attemptSettings.reasoningEffort,
      ...(route.nativeThreadId ? { publicThreadId: id, firstHandoff: route.firstHandoff } : {}),
    };
    await save();
    return settings;
  };

  const acceptTurn = async (id, submissionId, turnId) => {
    const route = routes[id];
    if (route.attemptSettings) route.attemptSettings.turnId = turnId;
    const notices = route.switchNotices;
    const changed = route.firstHandoff || notices?.[submissionId];
    delete route.firstHandoff;
    if (notices?.[submissionId]) notices[turnId] = notices[submissionId];
    if (changed) await save().catch(error => console.error('[conversation-handoff] 保存受理状态失败:', error.message));
  };

  // An insertion belongs to the current turn, including when a provider switch is pending.
  const deliver = async (id, text, attachments, submissionId, insertion) => {
    await models.waitForSwitch(id);
    const route = routes[id];
    const modelProviderId = (!insertion && route?.pendingProviderId) || owner(id);
    const attempted = {
      threadId: id, submissionId, text, attachments, modelProviderId,
      model: (!insertion && route?.runtimeModel) || route?.activeModel || route?.model || "",
    };
    await assertSendAvailable(id, { active: Boolean(insertion) });
    Object.assign(attempted, providers.channelContext?.(modelProviderId) || providers.channelAvailability?.(modelProviderId));
    try {
      if (insertion) await models.ensureRestored(id);
      else await models.prepareTurn(id, submissionId);
      const source = await storeFor(owner(id));
      const settings = insertion ? {} : await turnSettings(source, id, attempted);
      Object.assign(attempted, providers.assertChannelAvailable?.(modelProviderId));
      if (providers.assertChannelAvailable) {
        settings.assertExecution = () => Object.assign(attempted,
          providers.assertChannelAvailable(insertion ? modelProviderId : owner(id)));
      }
      const observation = providers.executionRecords?.observe?.(
        attempted, await providers.getClient({ modelProviderId: owner(id) }), nativeId(id),
      );
      let result;
      try {
        if (insertion) {
          const options = providers.assertChannelAvailable ? [settings] : insertion.options;
          result = await source.steerMessage(nativeId(id), insertion.turnId, text, attachments, submissionId, ...options);
        } else {
          result = await source.sendMessage(nativeId(id), text, attachments, submissionId, settings);
        }
        observation?.accept(result?.turn?.id || result?.turnId || insertion?.turnId || "", result?.turn);
      } finally {
        observation?.close();
      }
      if (!insertion && result?.turn?.id) await acceptTurn(id, submissionId, result.turn.id);
      return publicResult(id, result);
    } catch (error) {
      if (providers.executionRecords) {
        // A rejected question stays in the form, never in the retryable message list.
        providers.executionRecords.fail(insertion?.options[0]?.answerTurnId ? {...attempted, text:undefined} : attempted, error);
        const failure = modelFailure(error);
        if (failure.code !== "execution_failed") error.modelExecutionFailed = true;
        if (error.code !== "MODEL_CHANNEL_BALANCE" && (failure.code !== "execution_failed" || !error.statusCode)) {
          error.message = failure.reason;
        }
      }
      throw error;
    }
  };

  return {
    handleProtocolMessage, assertSendAvailable,
    sendMessage: (id, text, attachments, submissionId) => deliver(id, text, attachments, submissionId),
    steerMessage: (id, turnId, text, attachments, submissionId, ...options) =>
      deliver(id, text, attachments, submissionId, { turnId, options }),
  };
}
