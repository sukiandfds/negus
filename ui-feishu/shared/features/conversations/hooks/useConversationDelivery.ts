import { currentConversationId } from "../../../shared/api/conversationScope";
import { beginLatencySend } from "../realtime/latencyReceipts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaFile } from "../../../shared/model/media";
import { switchingTo, selectedForSend, settleSwitch } from "../model/providerSwitch";
import { optimisticMessageId, isOptimisticId } from "../../../../../windows/server/conversations/message-identity.mjs";
import { moveSentImages } from "../../attachments/data/sentImagePreviews";
import { executionApi } from "../../execution/data/executionApi";
import type { ProjectEvent } from "../../execution/model/types";
import {
  deliveryPatch,
  messageContentBlocks,
  queuedTranscriptMessage,
  beginOptimisticSend,
  createOptimisticMessage,
  createSubmissionId,
} from "../state/optimisticMessage";
import { isPendingThread } from "../model/pendingThread";
import type { useConversationCatalog } from "./useConversationCatalog";
import type { useConversationSession } from "./useConversationSession";
import type { useConversationModel } from "./useConversationModel";
import type { useConversationDrafts } from "./useConversationDrafts";
import type { useCodexExecution } from "../../execution/hooks/useCodexExecution";
import type { FollowUpQueueItem } from "../model/followUpQueue";
import type { SessionMessage, SubmissionModelSettings } from "../model/types";

type SendOptions = {
  retry?: SessionMessage;
  preparedThread?: string;
  finishUpload?: (submissionId: string) => Promise<MediaFile[]>;
};

export const attachmentsFromMessage = (message: SessionMessage): MediaFile[] => {
  const attachments = new Map<string, MediaFile>();
  for (const block of message.blocks || []) {
    if ("file" in block && block.file) attachments.set(block.file.id, block.file);
  }
  return [...attachments.values()];
};

export function useConversationDelivery(
  selection: ReturnType<typeof useConversationSession>,
  catalog: ReturnType<typeof useConversationCatalog>,
  execution: ReturnType<typeof useCodexExecution>,
  model: ReturnType<typeof useConversationModel>,
  waitForThread: ReturnType<typeof useConversationDrafts>["waitForThread"],
  conversationScope: string
) {
  const { draftSettingsRef, continueChoice, providerOf, currentProvider, markSubmitted, openedSettings } = model;
  const [retryingMessageId, setRetryingMessageId] = useState("");
  const [localSendVersion, setLocalSendVersion] = useState(0);
  const reconcilingSubmissionsRef = useRef(new Set<string>());
  const checkedSubmissionsRef = useRef(new Set<string>());
  const reconciledSubmissionsRef = useRef(new Set<string>());
  const submittingThreads = useRef(new Set<string>());
  const markLocalSend = useCallback(() => setLocalSendVersion(value => value + 1), []);

  const handleDeliveryEvent = useCallback(
    (event: ProjectEvent, acceptedQueueItem?: FollowUpQueueItem | null) => {
      if (event.type === "employee_model_switched") {
        selection.updateCurrentSession(event.threadId, current => ({ ...current, modelProviderId: event.modelProviderId }));
        selection.updateOptimisticMessage(event.threadId, optimisticMessageId(event.submissionId), selectedForSend(event.model));
      }
      if (event.type === "user_message_accepted") {
        if (acceptedQueueItem) {
          const message = queuedTranscriptMessage(acceptedQueueItem, event.submissionId);
          selection.addOptimisticMessage(event.threadId, {
            ...message,
            turnId: event.turnId,
            serverTimestamp: Boolean(acceptedQueueItem.sentAt),
          });
        }
        reconciledSubmissionsRef.current.add(event.submissionId);
        selection.updateOptimisticMessage(event.threadId, optimisticMessageId(event.submissionId), {
          ...deliveryPatch(undefined, undefined, event.turnId),
          protocolTurnId: event.turnId,
          ...(event.modelSwitch ? selectedForSend(event.modelSwitch) : {}),
        });
      }
      if (event.type === "user_message_submitted") {
        if (event.queueSubmissionId) selection.store.linkQueuedMessage(event.threadId, event.queueSubmissionId, event.submissionId);
        selection.updateOptimisticMessage(event.threadId, event.messageId || optimisticMessageId(event.submissionId), {
          createdAt: event.createdAt,
          serverTimestamp: true,
        });
        const generated = createOptimisticMessage(event.text, event.attachments || [], event.submissionId, event.createdAt);
        const message = {
          ...generated,
          id: event.messageId || generated.id,
          sequence: event.sequence,
          deliveryState: reconciledSubmissionsRef.current.has(event.submissionId) ? undefined : ("pending" as const),
          serverTimestamp: true,
          ...(event.displaySourceAgentId || event.authorId === "negus-system"
            ? { authorId: event.authorId, authorName: event.authorName, displaySourceAgentId: event.displaySourceAgentId }
            : {}),
        };
        selection.addOptimisticMessage(event.threadId, message);
      }
    },
    [selection.store, selection.addOptimisticMessage, selection.updateCurrentSession, selection.updateOptimisticMessage]
  );

  const reconcileMessage = useCallback(
    async (threadId: string, messageId: string, submissionId: string, scope: string, known?: Awaited<ReturnType<typeof executionApi.submissionStatus>>) => {
      if (reconcilingSubmissionsRef.current.has(submissionId) || reconciledSubmissionsRef.current.has(submissionId)) return;
      checkedSubmissionsRef.current.add(submissionId);
      reconcilingSubmissionsRef.current.add(submissionId);
      try {
        for (let attempt = 0; attempt < 30; attempt += 1) {
          const result = (attempt === 0 && known) || await executionApi.submissionStatus(threadId, submissionId, undefined, scope).catch(() => null);
          if (reconciledSubmissionsRef.current.has(submissionId)) return;
          if (result?.status === "accepted" || result?.status === "failed") {
            if (result.status === "accepted") reconciledSubmissionsRef.current.add(submissionId);
            selection.store.changeMessages(threadId, messages =>
              messages.map(message =>
                message.id === messageId
                  ? {
                      ...message,
                      ...settleSwitch(message, result.status === "failed"),
                      ...deliveryPatch(result.status === "failed" ? "failed" : undefined, result.error, result.turnId),
                      ...(result.modelSettings && { sendModelSettings: result.modelSettings }),
                    }
                  : message
              )
            );
            if (result.status === "accepted") {
              catalog.updateSessionSummary({ threadId, updatedAt: new Date().toISOString() });
            }
            await selection.loadSession(threadId, { retry: false, recovery: true, conversationId: scope });
            return;
          }
          if (attempt < 29) await new Promise(resolve => window.setTimeout(resolve, 2000));
        }
        // Keep the original submission ID. Reconfirm only; never repost an unknown delivery.
        if (!reconciledSubmissionsRef.current.has(submissionId)) {
          selection.updateOptimisticMessage(threadId, messageId, {
            deliveryError: "确认超时，未重复发送。请点“重新确认指令”查询原提交。",
            modelSwitchState: undefined,
          });
        }
      } finally {
        reconcilingSubmissionsRef.current.delete(submissionId);
      }
    },
    [selection.store, selection.updateOptimisticMessage, selection.updateCurrentSession, selection.loadSession, catalog.updateSessionSummary]
  );

  const sendDirectMessage = async (
    text: string,
    attachments: MediaFile[] = [],
    { retry, preparedThread, finishUpload }: SendOptions = {}
  ) => {
    const messageText = text.trim();
    const requestedThreadId = preparedThread || selection.selectedId;
    if ((!messageText && !attachments.length) || !requestedThreadId || submittingThreads.current.has(requestedThreadId)) return false;
    submittingThreads.current.add(requestedThreadId);
    const replacingMessageId = retry?.id;
    const retryStartedTurn = retry?.deliveryState === "failed" && (retry.turnId || retry.protocolTurnId);
    const existingSubmissionId = retryStartedTurn ? "" : retry?.submissionId;
    const current = selection.store.get(requestedThreadId);
    const draft = draftSettingsRef.current.get(requestedThreadId);
    const replaced = replacingMessageId ? current.session?.messages.find(item => item.id === replacingMessageId) : undefined;
    const retryUnaccepted = Boolean(existingSubmissionId && (replaced?.deliveryState === "failed" || replaced?.deliveryState === "pending"));
    const continued = continueChoice.current === requestedThreadId;
    continueChoice.current = "";
    const choice = draft || (requestedThreadId === selection.selectedId ? openedSettings : undefined);
    let modelSettings: SubmissionModelSettings | undefined = retry ? retry.sendModelSettings : current.executionStatus.active ? undefined : choice;
    if (continued && modelSettings) modelSettings = { ...modelSettings, whenIdle: undefined, continueCurrent: true };
    const retryModel = retry?.modelSwitch || "";
    const provider = (modelSettings?.continueCurrent || current.session?.conversationKind === "direct")
      && (current.session?.modelProviderId || currentProvider());
    const switchingProvider = Boolean(
      provider && modelSettings?.model && !current.executionStatus.active && provider !== providerOf(modelSettings.model)
    );
    let threadId = requestedThreadId;
    const submissionId = existingSubmissionId || createSubmissionId();
    beginLatencySend(requestedThreadId,submissionId);
    if (replacingMessageId) {
      moveSentImages(replaced?.submissionId, submissionId);
      selection.removeOptimisticMessage(threadId, replacingMessageId);
    }
    reconciledSubmissionsRef.current.delete(submissionId);
    let optimisticMessage = beginOptimisticSend(
      messageText,
      attachments,
      message => {
        const row: SessionMessage = {
          ...message,
          deliveryState: finishUpload ? "sending" : "preparing",
          ...(modelSettings && { sendModelSettings: modelSettings }),
          ...(switchingProvider || (retryUnaccepted && retryModel)
            ? switchingTo(modelSettings?.model || retryModel)
            : retryModel
              ? selectedForSend(retryModel)
              : {}),
        };
        selection.addOptimisticMessage(threadId, row);
        return row;
      },
      submissionId
    );
    markLocalSend();
    const moveMessage = (target: string) => {
      if (target === threadId) return;
      selection.removeOptimisticMessage(threadId, optimisticMessage.id);
      threadId = target;
      selection.addOptimisticMessage(threadId, optimisticMessage);
    };
    const updateDelivery = (deliveryState: "pending" | "failed" | "occupied" | undefined, turnId?: string, deliveryError?: string) => {
      if (deliveryState && reconciledSubmissionsRef.current.has(submissionId)) return;
      const message = selection.store.get(threadId).session?.messages.find(item => item.id === optimisticMessage.id);
      selection.updateOptimisticMessage(threadId, optimisticMessage.id, {
        ...deliveryPatch(deliveryState, deliveryError, turnId),
        ...(deliveryState !== "pending" ? settleSwitch(message || optimisticMessage, Boolean(deliveryState)) : {}),
      });
    };
    try {
      const created = await waitForThread(requestedThreadId);
      if (!created) throw new Error("新对话创建失败，请重试");
      if (created !== threadId) {
        submittingThreads.current.add(created);
        moveMessage(created);
      }
      if (!retry && draft && isPendingThread(requestedThreadId) && draftSettingsRef.current.get(created) === draft) {
        // Creation already persisted this draft for the first turn.
        modelSettings = undefined;
        selection.updateOptimisticMessage(threadId, optimisticMessage.id, { sendModelSettings: undefined });
      }
      if (finishUpload) {
        attachments = await finishUpload(submissionId);
        optimisticMessage = { ...optimisticMessage, blocks: messageContentBlocks(optimisticMessage.id, messageText, attachments) };
        selection.updateOptimisticMessage(threadId, optimisticMessage.id, { blocks: optimisticMessage.blocks });
        finishUpload = undefined;
      }
      // Upload or thread creation can outlast the idle state seen on click.
      if (!retry && selection.store.get(threadId).executionStatus.active && !modelSettings?.continueCurrent) {
        modelSettings = undefined;
        selection.updateOptimisticMessage(threadId, optimisticMessage.id, {
          sendModelSettings: undefined, modelSwitch: undefined, modelSwitchState: undefined,
        });
      }
      if (modelSettings && !modelSettings.whenIdle) markSubmitted(threadId, modelSettings);
      selection.updateOptimisticMessage(threadId, optimisticMessage.id, { deliveryState: "sending" });
      const scope = currentConversationId(threadId);
      const attempt = await execution.sendMessage(
        messageText,
        attachments.map(file => file.id),
        submissionId,
        threadId,
        scope,
        retryUnaccepted,
        modelSettings
      );
      if (reconciledSubmissionsRef.current.has(submissionId) && attempt?.outcome !== "accepted") return true;
      if (!attempt || attempt.outcome === "failed") {
        const reason = attempt?.error || "发送失败";
        updateDelivery("failed", undefined, reason);
        return false;
      }
      if (attempt.outcome === "uncertain") {
        updateDelivery("pending");
        void reconcileMessage(threadId, optimisticMessage.id, submissionId, scope);
        return true;
      }
      const confirmedByEvent = reconciledSubmissionsRef.current.has(submissionId);
      moveMessage(attempt.result.threadId);
      reconciledSubmissionsRef.current.add(submissionId);
      if (attempt.result.modelProviderId) {
        selection.updateCurrentSession(threadId, session => ({
          ...session, unboundCopy: false, modelProviderId: attempt.result.modelProviderId,
        }));
      }
      updateDelivery(undefined, attempt.result.turnId);
      catalog.updateSessionSummary({ threadId, updatedAt: new Date().toISOString() });
      if (!confirmedByEvent) void selection.loadSession(threadId, { retry: false, conversationId: scope });
      return true;
    } catch (error) {
      if (finishUpload) {
        selection.removeOptimisticMessage(threadId, optimisticMessage.id);
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      updateDelivery("failed", undefined, reason);
      return false;
    } finally {
      submittingThreads.current.delete(requestedThreadId);
      submittingThreads.current.delete(threadId);
    }
  };

  useEffect(() => {
    const threadId = selection.selectedId;
    if (!threadId || isPendingThread(threadId)) return;
    for (const message of selection.session?.messages || []) {
      if (message.source !== "native-goal" && isOptimisticId(message.id) && message.submissionId && !checkedSubmissionsRef.current.has(message.submissionId) && message.deliveryState === "pending") {
        void reconcileMessage(threadId, message.id, message.submissionId, currentConversationId(threadId));
      }
    }
  }, [selection.selectedId, selection.session, conversationScope, reconcileMessage]);

  const retryPendingMessage = async (message: SessionMessage) => {
    if (!message.submissionId || retryingMessageId) return false;
    setRetryingMessageId(message.id);
    try {
      if (message.deliveryState === "pending") {
        const threadId = selection.selectedIdRef.current;
        const scope = currentConversationId(threadId);
        const result = await executionApi.submissionStatus(threadId, message.submissionId, undefined, scope).catch(() => null);
        if (!result || selection.selectedIdRef.current !== threadId) return false;
        if (reconciledSubmissionsRef.current.has(message.submissionId)) return true;
        if (result.status === "unknown") return false;
        if (result.status === "accepted" || result.status === "pending") {
          void reconcileMessage(threadId, message.id, message.submissionId, scope, result);
          return result.status === "accepted";
        }
        if (result.status === "failed") message = { ...message, deliveryState: "failed", turnId: result.turnId || message.turnId, sendModelSettings: result.modelSettings || message.sendModelSettings };
      }
      if (message.deliveryState === "failed") {
        const threadId = selection.selectedId;
        const settings = draftSettingsRef.current.get(threadId) || message.sendModelSettings || openedSettings;
        if (settings && !await model.prepareSend(false, settings)) return false;
        message = { ...message, sendModelSettings: settings };
      }
      return await sendDirectMessage(message.text, attachmentsFromMessage(message), { retry: message });
    } finally {
      setRetryingMessageId("");
    }
  };

  return { localSendVersion, markLocalSend, sendDirectMessage, retryPendingMessage, retryingMessageId, handleDeliveryEvent };
}
