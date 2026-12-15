import { useEffect, useRef, useState, type RefObject } from "react";
import type { useConversationSession } from "./useConversationSession";
import type { useConversationCatalog } from "./useConversationCatalog";
import type { useCodexExecution } from "../../execution/hooks/useCodexExecution";
import type { useContextManagement } from "../../context-management/hooks/useContextManagement";
import type { SessionMessage, SubmissionModelSettings } from "../model/types";
import { createSubmissionId } from "../state/optimisticMessage";
import { isPendingThread } from "../model/pendingThread";
import { modelApi } from "../../models/data/modelApi";
import { useModels } from "../../models/hooks/useModels";
import { providerIdForModel, resolveVisibleModel, useModelDefaults } from "../../models/model/modelDefaults";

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
  const employeeDirect = selection.session?.conversationKind === "direct" || Boolean(new URLSearchParams(window.location.search).get("agent"));
  const pending = isPendingThread(selection.selectedId);
  const loadingHistory = !pending && !task && successfulSettings === undefined && Boolean(selection.selectedId);
  const savedModel = task ? task.model || recordedModel : successfulSettings?.model;
  const provider = task ? task.modelProviderId : successfulSettings?.modelProviderId;
  const persistedModel = savedModel && provider && provider !== "current" && !savedModel.includes("::")
    ? provider + "::" + savedModel : savedModel || "";
  const initialModel = persistedModel || (pending && selection.session?.model)
    || (!loadingHistory && !task && resolveVisibleModel(modelManager.models, modelDefaults, "", ""));
  const key = selection.composerKey;
  const [opened, setOpened] = useState<{ key: string; model: string; reasoningEffort: string }>();
  // Freeze the initial choice for this composer, including the pending-to-created transition.
  const initial = opened?.key === key ? opened : undefined;
  if (!initial && initialModel && selection.session && (pending || task || successfulSettings || contextManagement.ready)) {
    const saved = task || successfulSettings;
    const reasoningEffort = saved ? saved.reasoningEffort || "" : modelDefaults.effort;
    setOpened({ key, model: initialModel, reasoningEffort });
  } else if (opened && !initial) setOpened(undefined);
  const draftSettingsRef = useRef(new Map<string, { model: string; reasoningEffort: string }>());
  const [, setDraftVersion] = useState(0);
  useEffect(() => {
    const id = selection.selectedId;
    return () => { if (!isPendingThread(id)) draftSettingsRef.current.delete(id); };
  }, [selection.selectedId]);
  const modelDraft = draftSettingsRef.current.get(selection.selectedId);
  const visibleModel = modelDraft?.model || initial?.model || "";
  const visibleEffort = modelDraft?.reasoningEffort ?? initial?.reasoningEffort ?? "";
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
  const crossProvider = Boolean(!pending && !task && !selection.session?.unboundCopy && visibleModel && currentProvider() && providerOf(visibleModel) !== currentProvider());
  const prepareSend = async (queue = false): Promise<string | false> => {
    const threadId = selection.selectedIdRef.current;
    if (!threadId || threadId !== selection.selectedId || switchResponse.current) return false;
    setSendPreparationError(null);
    const fail = (message: string) => { setSendPreparationError({ threadId, message }); return false as const; };
    if (!visibleModel && !pending && !task) return fail("正在读取上次使用的模型，请稍后发送或先选择模型");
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
      draftSettingsRef.current.set(result.session.threadId, { model: request.model, reasoningEffort: request.reasoningEffort });
      selection.selectSession(result.session.threadId);
      void selection.loadSession(result.session.threadId).catch(() => {});
      void catalog.refreshSessions();
      return finishSwitch(result.session.threadId);
    } catch (reason) {
      setProviderSwitchError(reason instanceof Error ? reason.message : "创建新对话失败");
      return false;
    } finally {
      switchInFlight.current = false;
      setProviderSwitchBusy(false);
    }
  };

  const openedSettings: SubmissionModelSettings | undefined = initial && !task && !pending
    ? { model: initial.model, reasoningEffort: initial.reasoningEffort,
        ...(employeeDirect && !recordedModel && successfulSettings === null && { initialOnly: true }) }
    : undefined;

  return {
    draftSettingsRef, modelChoiceRef, providerOf, currentProvider, crossProvider, continueChoice,
    markSubmitted: contextManagement.markSubmitted, stageUnrecordedModel, prepareSend, visibleModel, visibleEffort,
    openedSettings,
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
