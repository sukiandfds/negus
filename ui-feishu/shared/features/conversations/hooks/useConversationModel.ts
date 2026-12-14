import { useEffect, useRef, useState, type RefObject } from "react";
import type { useConversationSession } from "./useConversationSession";
import type { useConversationCatalog } from "./useConversationCatalog";
import type { useCodexExecution } from "../../execution/hooks/useCodexExecution";
import type { useContextManagement } from "../../context-management/hooks/useContextManagement";
import type { SessionMessage } from "../model/types";
import { createSubmissionId } from "../state/optimisticMessage";
import { isPendingThread } from "../model/pendingThread";
import { modelApi } from "../../models/data/modelApi";
import { useModels } from "../../models/hooks/useModels";
import { providerIdForModel, resolveVisibleEffort, resolveVisibleModel, useModelDefaults } from "../../models/model/modelDefaults";

export function useConversationModel(
  selection: ReturnType<typeof useConversationSession>,
  catalog: ReturnType<typeof useConversationCatalog>,
  contextManagement: ReturnType<typeof useContextManagement>,
  status: ReturnType<typeof useCodexExecution>["status"],
  editingMessageRef: RefObject<SessionMessage | null>,
  conversationScope: string,
) {
  const [providerSwitch, setProviderSwitch] = useState<{
    threadId: string;
    title: string;
    model: string;
    reasoningEffort: string;
    providerName: string;
    requestId: string;
  } | null>(null);
  const switchResponse = useRef<((id: string | false) => void) | null>(null);
  const continueChoice = useRef("");
  const switchInFlight = useRef(false);
  const [providerSwitchBusy, setProviderSwitchBusy] = useState(false);
  const [providerSwitchError, setProviderSwitchError] = useState("");
  const [sendPreparationError, setSendPreparationError] = useState<{ threadId: string; message: string } | null>(null);
  const runningModelRef = useRef(new Map<string, { turnId: string; model: string }>());
  const modelManager = useModels();
  const modelDefaults = useModelDefaults();
  const recordedModel = contextManagement.status.threadId === selection.selectedId ? contextManagement.status.model : "";
  const successfulSettings = contextManagement.status.threadId === selection.selectedId
    ? contextManagement.status.lastSuccessfulSettings : undefined;
  const task = selection.session?.conversationKind === "task" ? selection.session : undefined;
  const savedModel = task ? recordedModel || task.model || successfulSettings?.model || "" : successfulSettings?.model || "";
  const savedProvider = task?.modelProviderId || successfulSettings?.modelProviderId;
  const employeeDirect = selection.session?.conversationKind === "direct" || Boolean(new URLSearchParams(window.location.search).get("agent"));
  // A cold employee view has no success record yet. Only a completed read can establish an empty history.
  const loadingEmployeeModel = (employeeDirect || (!selection.session && selection.loadingSession))
    && Boolean(selection.selectedId) && !isPendingThread(selection.selectedId)
    && !savedModel && !contextManagement.ready && successfulSettings === undefined;
  const modelName = task && savedProvider ? savedModel.split("::").at(-1) || "" : savedModel;
  const boundModel = modelName && savedProvider && savedProvider !== "current" && !modelName.includes("::")
    ? savedProvider + "::" + modelName : modelName;
  const persistedModel = task ? boundModel : loadingEmployeeModel ? "" : resolveVisibleModel(modelManager.models, modelDefaults, boundModel, "");
  const draftSettingsRef = useRef(new Map<string, { model: string; reasoningEffort: string }>());
  const [, setDraftVersion] = useState(0);
  useEffect(() => {
    const id = selection.selectedId;
    return () => { if (!isPendingThread(id)) draftSettingsRef.current.delete(id); };
  }, [selection.selectedId]);
  const modelDraft = draftSettingsRef.current.get(selection.selectedId);
  const visibleModel = modelDraft?.model || persistedModel;
  const visibleEffort = modelDraft?.reasoningEffort
    ?? resolveVisibleEffort(modelManager.models, modelDefaults, visibleModel, task?.reasoningEffort || successfulSettings?.reasoningEffort || "");
  if (status.active && status.threadId === selection.selectedId) {
    const previous = runningModelRef.current.get(selection.selectedId);
    if (!previous || !previous.model || previous.turnId !== status.turnId) runningModelRef.current.set(selection.selectedId, { turnId: status.turnId, model: recordedModel || visibleModel });
  } else runningModelRef.current.delete(selection.selectedId);
  const usageModel = status.active ? runningModelRef.current.get(selection.selectedId)?.model || '' : persistedModel;
  const modelChoiceRef = useRef({ threadId: "", contextSettled: false });
  modelChoiceRef.current = {
    threadId: selection.selectedId,
    contextSettled: contextManagement.status.threadId === selection.selectedId && !selection.loadingSession
      && (selection.store.synced.has(selection.selectedId) || Boolean(contextManagement.status.updatedAt) || contextManagement.status.phase === "failed"),
  };
  const commitSettings = async (threadId: string, model: string, reasoningEffort: string, scope = conversationScope, continueSubmission = "") => {
    if (!model) return { threadId };
    const result = await modelApi.update(threadId, model, undefined, reasoningEffort, scope, continueSubmission);
    const target = result.threadId || threadId;
    if (reasoningEffort && result.reasoningEffort !== reasoningEffort) {
      await modelApi.updateReasoningEffort(target, reasoningEffort, undefined, scope);
    }
    contextManagement.markSubmitted(target, { model, reasoningEffort });
    return { threadId: target, switched: result.switched, provider: result.modelProvider };
  };
  const stageUnrecordedModel = async (threadId: string) => {
    if (selection.selectedIdRef.current !== threadId) throw new Error("对话已切换，操作已取消");
    if (!isPendingThread(threadId) && providerIdForModel(modelManager.models, visibleModel)
      !== providerIdForModel(modelManager.models, persistedModel)) {
      throw new Error("请先发送一条消息确认切换配置");
    }
    await commitSettings(threadId, visibleModel, visibleEffort);
  };

  const providerOf = (model: string) => providerIdForModel(modelManager.models, model);
  const currentProvider = () => (selection.session?.modelProviderId || providerIdForModel(modelManager.models, persistedModel));
  const crossProvider = Boolean((!task || modelDraft) && !selection.session?.unboundCopy && visibleModel && persistedModel && providerOf(visibleModel) !== currentProvider());
  const prepareSend = async (queue = false): Promise<string | false> => {
    const threadId = selection.selectedIdRef.current;
    if (!threadId || threadId !== selection.selectedId || switchResponse.current) return false;
    setSendPreparationError(null);
    const fail = (message: string) => { setSendPreparationError({ threadId, message }); return false as const; };
    if (loadingEmployeeModel && !modelDraft) return fail("正在读取上次使用的模型，请稍后发送或先选择模型");
    if (isPendingThread(threadId) || !crossProvider) return threadId;
    if (status.active) return fail("当前任务运行中，请完成后再发送到其他配置");
    if (queue) return fail("切换配置需要先退出等候队列模式，再点击发送");
    if (employeeDirect) return threadId;
    if (editingMessageRef.current) return fail("请先退出编辑，再发送到其他配置");
    const entry = modelManager.models.find(item => item.model === visibleModel);
    return new Promise(resolve => {
      switchResponse.current = resolve;
      setProviderSwitchError("");
      setProviderSwitch({ threadId, title: selection.session?.title || "当前对话", model: visibleModel,
        reasoningEffort: visibleEffort, providerName: entry?.providerDisplayName || providerOf(visibleModel), requestId: createSubmissionId() });
    });
  };

  const changeModel = async (model: string, reasoningEffort = visibleEffort) => {
    const id = selection.selectedId;
    if (!id || selection.selectedIdRef.current !== id || !model) return false;
    setSendPreparationError(null);
    const draft = { model, reasoningEffort };
    draftSettingsRef.current.set(id, draft);
    setDraftVersion(version => version + 1);
    return true;
  };

  const finishSwitch = (target: string | false) => {
    switchResponse.current?.(target);
    switchResponse.current = null;
    setProviderSwitch(null);
    setProviderSwitchError("");
    return true;
  };
  const cancelProviderSwitch = () => !switchInFlight.current && finishSwitch(false);
  const continueProviderSwitch = () => {
    if (!providerSwitch || switchInFlight.current || !switchResponse.current) return;
    if (selection.selectedIdRef.current !== providerSwitch.threadId) { cancelProviderSwitch(); return; }
    continueChoice.current = providerSwitch.threadId;
    finishSwitch(providerSwitch.threadId);
  };

  const confirmProviderSwitch = async () => {
    const request = providerSwitch;
    if (!request || switchInFlight.current || !switchResponse.current) return false;
    switchInFlight.current = true;
    setProviderSwitchBusy(true);
    setProviderSwitchError("");
    try {
      if (selection.selectedIdRef.current !== request.threadId || selection.store.get(request.threadId).executionStatus.active) {
        throw new Error("对话已切换或任务正在运行，请返回重试");
      }
      const result = await modelApi.copyToProvider(request.threadId, request.model, request.reasoningEffort, conversationScope, request.requestId);
      catalog.updateSessionSummary(result.session);
      contextManagement.applyModelSettings(result.session.threadId, {
        model: result.model, reasoningEffort: result.reasoningEffort, committed: true,
      });
      selection.selectSession(result.session.threadId);
      void selection.loadSession(result.session.threadId).catch(() => {});
      void catalog.refreshSessions(false, result.session.threadId, false);
      return finishSwitch(result.session.threadId);
    } catch (reason) {
      setProviderSwitchError(reason instanceof Error ? reason.message : "创建新对话失败");
      return false;
    } finally {
      switchInFlight.current = false;
      setProviderSwitchBusy(false);
    }
  };

  return {
    draftSettingsRef, modelChoiceRef, providerOf, currentProvider, crossProvider, continueChoice,
    commitSettings, stageUnrecordedModel, prepareSend, visibleModel, visibleEffort,
    controls: {
      providerSwitch, providerSwitchBusy, providerSwitchError,
      confirmProviderSwitch, continueProviderSwitch, cancelProviderSwitch,
      visibleModel, usageModel, visibleEffort, models: modelManager.models, modelsLoading: modelManager.loading,
      modelChanging: false, modelError: modelManager.error, changeModel,
      changeReasoningEffort: (reasoningEffort: string) => changeModel(visibleModel, reasoningEffort),
      sendPreparationError: sendPreparationError?.threadId === selection.selectedId ? sendPreparationError.message : "",
    },
  };
}
