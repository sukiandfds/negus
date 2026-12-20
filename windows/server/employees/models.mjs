import { isReasoningEffort } from "../models/reasoning-efforts.mjs";
import { clean, statusError, CURRENT_MODEL_PROVIDER_ID } from "../models/model-provider-config.mjs";
import { employeeSelection, employeeContext, nativeThreadId, routeForEmployee } from "./employee-model.mjs";
import { startDirectHandoff } from "../conversations/conversation-provider-handoff.mjs";
import { acceptedInputEvent } from "../conversations/conversation-input.mjs";
import { activeSegment } from "./sessions.mjs";

// An in-flight turn keeps its own route. Apply pending settings to the next idle send.
export const pendingForSend = (employee, status) => status.active ? null : employee.pendingModelSettings;

export function employeeModels({
  registry, modelProviders, conversationStore, execution, readSavedHistory, readRuntimeContext,
  statusFor, modelChanges, sendLocks, openPromises, threads, employeeForThread,
}) {
  const { reconcileEmployeeIdle, clientForThread, resumeThread } = threads;
  const records = modelProviders?.executionRecords;
  const modelSwitchEvent = (change, state) => change && modelProviders?.modelEvents?.record(change, state);
  const assertSendAvailable = async (employeeId, { modelSettings } = {}) => {
    if (!modelProviders?.assertChannelAvailable) return;
    await modelProviders.refreshShared?.().catch(() => {});
    const employee = registry.require(employeeId);
    const route = modelSettings?.model ? modelProviders.resolveRoute({ model: modelSettings.model, allowRetired: true })
      : routeForEmployee(pendingForSend(employee, statusFor(employeeId)) || employee);
    return modelProviders.assertChannelAvailable(route.modelProviderId);
  };

  const getModelSelection = employeeId => employeeSelection(registry.require(employeeId), records, readSavedHistory);
  const runtimeContextForThread = async threadId => {
    const saved = employeeForThread(clean(threadId, 120));
    const [runtime, selection] = await Promise.all([
      readRuntimeContext?.(routeForEmployee(saved).modelProviderId, nativeThreadId(saved)),
      records && getModelSelection(saved.id),
    ]);
    return employeeContext(saved, runtime, selection);
  };

  const updateModelSettings = (employeeId, settings = {}, { modelChange, selectionSubmission = "", restorePrevious = false, initialOnly = false } = {}) => {
    const previous = modelChanges.get(employeeId);
    const task = (async () => {
      await previous?.catch(() => {});
      await openPromises.get(employeeId);
      if (sendLocks.has(employeeId)) throw statusError("员工正在处理消息，不能修改配置", 409);
      await reconcileEmployeeIdle(employeeId);
      if (statusFor(employeeId).active) throw statusError("员工正在处理消息，不能修改模型", 409);
      const employee = registry.require(employeeId);
      if (initialOnly && (employee.model || employee.pendingModelSettings || records?.lastSuccess(employee.mainThreadId))) return { skipped: true };
      const selected = { ...employee, ...employee.pendingModelSettings, ...settings };
      if (!isReasoningEffort(selected.reasoningEffort ?? "")) throw statusError("无效的思考等级", 400);
      await modelProviders.refreshShared?.();
      const route = modelProviders.resolveRoute({ model: selected.model, modelProviderId: Object.hasOwn(settings, "model") ? settings.modelProviderId || "" : selected.modelProviderId, allowRetired: restorePrevious });
      modelProviders.assertChannelAvailable?.(route.modelProviderId);
      const next = { modelProviderId: route.modelProviderId, model: route.model, reasoningEffort: selected.reasoningEffort };
      if (employee.mainThreadId && next.modelProviderId === employee.modelProviderId
        && next.model === employee.model && next.reasoningEffort === employee.reasoningEffort) {
        if (employee.pendingModelSettings || employee.selectionSubmission !== selectionSubmission) {
          await registry.setPendingModelSettings(employeeId, null, selectionSubmission);
          await modelSwitchEvent(employee.pendingModelSettings?.modelChange, 'superseded');
        }
        return { employee: registry.get(employeeId), status: statusFor(employeeId) };
      }
      if (selectionSubmission && employee.mainThreadId && records && !records.lastSuccess(employee.mainThreadId)) {
        const previous = (await getModelSelection(employeeId)).lastSuccessfulSettings;
        if (previous) records.rememberSuccess(employee.mainThreadId, previous, true);
      }
      const pending = { ...next, selectionSubmission, modelSelectionSource: "explicit", ...(modelChange ? { modelChange: { ...modelChange, next } } : {}) };
      if (!employee.mainThreadId) return applyModelSettings(employeeId, pending);
      await registry.setPendingModelSettings(employeeId, pending);
      await modelSwitchEvent(employee.pendingModelSettings?.modelChange, 'superseded');
      return { employee: { ...employee, ...pending }, status: statusFor(employeeId) };
    })();
    modelChanges.set(employeeId, task);
    return task.finally(() => { if (modelChanges.get(employeeId) === task) modelChanges.delete(employeeId); });
  };

  const switchProvider = async (employee, runtimeClient, nextSettings, source) => {
    const { id: employeeId, mainThreadId: threadId } = employee;
    const previous = records && (await getModelSelection(employeeId)).lastSuccessfulSettings;
    if (previous) records.rememberSuccess(threadId, previous, true);
    const original = activeSegment(employee);
    const originalAvailable = modelProviders.channelAvailability?.(original.providerId)?.available !== false;
    if (originalAvailable) {
      const currentClient = await clientForThread(threadId, employee);
      const reply = await currentClient.request('thread/read', { threadId, includeTurns: false }).catch(error => {
        if (!/thread not loaded/i.test(error.message)) throw error;
        return null;
      });
      if (reply?.thread?.status?.type === 'active') throw statusError('员工正在处理消息，不能修改配置', 409);
      original.path = reply?.thread?.path;
    }
    if (!original.path) {
      const info = await readSavedHistory?.(original.providerId, original.threadId, 'all', { metadataOnly: true });
      original.path = info?.path;
    }
    await startDirectHandoff({
      previous: original,
      start: async () => {
        const result = await threads.startEmployeeThread(runtimeClient, employee, nextSettings.model, nextSettings);
        if (result.thread?.id)
          await runtimeClient.request('thread/name/set', { threadId: result.thread.id, name: employee.conversationTitle || `${employee.name} · 长期主对话` });
        return result;
      },
      discard: nativeId => runtimeClient.request('thread/unsubscribe', { threadId: nativeId }),
      register: async (nativeId, previousSegment, runtime) => {
        await registry.setModelSettings(employee.id, nextSettings, {
          source,
          runtimeThreadId: nativeId,
          modelSwitchPending: nextSettings.model,
          historySegments: [...(employee.historySegments || []), previousSegment],
        });
        threads.registerHandoff(employee, nativeId, runtimeClient, runtime);
      },
    });
  };

  const applyModelSettings = async (employeeId, settings = {}, options = {}) => {
    const employee = registry.require(employeeId);
    if (statusFor(employee.id).active) throw statusError("员工正在处理消息，不能修改模型", 409);
    const hasModel = Object.hasOwn(settings, "model");
    const requestedModel = clean(hasModel ? settings.model : employee.model, 120);
    const explicitProviderId = clean(settings.modelProviderId, 80);
    const requestedProviderId = hasModel && requestedModel && modelProviders && !explicitProviderId
      ? ""
      : explicitProviderId || clean(employee.modelProviderId, 80) || CURRENT_MODEL_PROVIDER_ID;
    if (!modelProviders && requestedProviderId !== CURRENT_MODEL_PROVIDER_ID) {
      throw statusError("当前员工运行时未启用外部模型供应商", 503);
    }
    const requestedRoute = modelProviders && !requestedProviderId
      ? modelProviders.resolveRoute({ model: requestedModel })
      : { modelProviderId: requestedProviderId, model: modelProviders ? requestedModel : clean(settings.model, 120) };
    const currentRoute = routeForEmployee(employee);
    modelProviders?.assertChannelAvailable?.(requestedRoute.modelProviderId);
    const switchingProvider = currentRoute.modelProviderId !== requestedRoute.modelProviderId;
    const switchingModel = currentRoute.model !== requestedRoute.model;
    const runtimeClient = await threads.clientForRoute(requestedRoute);
    const reasoningEffort = clean(Object.hasOwn(settings, "reasoningEffort") ? settings.reasoningEffort : employee.reasoningEffort, 40);
    const nextSettings = { modelProviderId: requestedRoute.modelProviderId, model: requestedRoute.model, reasoningEffort, selectionSubmission: settings.selectionSubmission };
    const threadId = employee.mainThreadId;
    const source = options.source || "explicit";
    if (threadId && switchingProvider && modelProviders) {
      await switchProvider(employee, runtimeClient, nextSettings, source);
      return { employee: registry.get(employee.id), status: statusFor(employee.id) };
    }
    const switchingEffort = reasoningEffort !== clean(employee.reasoningEffort, 40);
    if (threadId && (switchingModel || switchingEffort)) {
      await resumeThread(threadId, employee);
      const currentClient = await clientForThread(threadId, employee);
      const updatedSettings = {
        ...(switchingModel ? { model: requestedRoute.model } : {}),
        ...(reasoningEffort && switchingEffort ? { effort: reasoningEffort } : {}),
      };
      if (Object.keys(updatedSettings).length) await currentClient.request("thread/settings/update", { threadId, ...updatedSettings });
      threads.freshThreads.delete(threadId);
    }
    const updated = await registry.setModelSettings(employee.id, nextSettings, { source });
    return { employee: updated, status: statusFor(employee.id) };
  };

  const applyPending = async (employeeId, pending) => {
    try {
      await applyModelSettings(employeeId, pending, { source: pending.modelSelectionSource || "default" });
    } catch (error) {
      await modelSwitchEvent(pending.modelChange, "apply_failed");
      throw error;
    }
    const employee = registry.require(employeeId);
    await modelSwitchEvent(pending.modelChange, "applied");
    return employee;
  };

  const selectionId = employee => (employee.pendingModelSettings || employee).selectionSubmission;
  const restoreFailedModel = async (employeeId, confirmedUnaccepted) => {
    const employee = registry.require(employeeId);
    const threadId = employee.mainThreadId;
    const submission = selectionId(employee);
    if (!submission || (!records?.failedSubmission?.(threadId, submission) && !await confirmedUnaccepted?.(threadId, submission))) return;
    const current = registry.require(employeeId);
    if (current.mainThreadId !== threadId || selectionId(current) !== submission) return;
    const previous = records?.lastSuccess(threadId);
    if (previous?.model) await updateModelSettings(employeeId, {
      ...previous, model: previous.model.split("::").at(-1), reasoningEffort: previous.reasoningEffort || "",
    }, { restorePrevious: true });
  };

  const recordSwitch = async (employee, { conversationId, threadId, requestId, turnId }) => {
    const model = employee.modelSwitchPending;
    try {
      await conversationStore.appendMessage?.({
        conversationId,
        message: {
          id: `model-switch:${turnId}`, role: "system", text: model,
          submissionId: requestId, turnId, source: "employee-model-switch",
        },
      });
    } catch (error) {
      console.warn("[employee-runtime] model switch notice storage failed:", error.message);
    }
    await registry.clearModelSwitchNotice(employee.id)
      .catch(error => console.warn("[employee-runtime] model switch receipt storage failed:", error.message));
    execution?.publishThreadEvent?.(threadId, acceptedInputEvent(threadId, requestId, turnId, { modelSwitch: model }));
  };

  return { assertSendAvailable, getModelSelection, updateModelSettings, applyPending, restoreFailedModel, recordSwitch, getRuntimeContext: runtimeContextForThread };
}
