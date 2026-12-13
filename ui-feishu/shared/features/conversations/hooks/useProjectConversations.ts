import { useConversationModel } from "./useConversationModel";
import { useCallback, useEffect, useRef, useState } from "react";
import { terminalPhases } from "../../../../../windows/server/execution/protocol.mjs";
import { currentConversationId } from "../../../shared/api/conversationScope";
import type { MediaFile } from "../../../shared/model/media";
import type { RealtimeRecoveryReason } from "../../../shared/model/realtime";
import { useContextManagement } from "../../context-management/hooks/useContextManagement";
import { executionApi } from "../../execution/data/executionApi";
import { useCodexExecution } from "../../execution/hooks/useCodexExecution";
import type { ProjectEvent } from "../../execution/model/types";
import { conversationApi } from "../data/conversationApi";
import { useConversationEvents } from "../realtime/useConversationEvents";
import { readInitialConversationState } from "../state/initialConversation";
import { useConversationCatalog } from "./useConversationCatalog";
import { presentConversationError, useConversationSession } from "./useConversationSession";
import { useFollowUpQueue } from "./useFollowUpQueue";
import { useThreadGoal } from "../../goals/hooks/useThreadGoal";
import { isPendingThread } from "../model/pendingThread";
import type { SessionMessage } from "../model/types";
import { createOptimisticMessage, createSubmissionId } from "../state/optimisticMessage";
import { useConversationDrafts } from "./useConversationDrafts";
import { useConversationDelivery } from "./useConversationDelivery";

const conversationLocationKey = () => {
  const params = new URLSearchParams(window.location.search);
  return JSON.stringify([
    params.get("thread") || "",
    params.get("agent") || "",
    params.get("employee") || "",
    params.get("conversation") || "",
    params.get("archived") === "1",
  ]);
};

export function useProjectConversations() {
  const conversationScope = currentConversationId();
  const [initial] = useState(readInitialConversationState);
  const selection = useConversationSession(initial);
  const serverThreadId = isPendingThread(selection.selectedId) ? "" : selection.selectedId;

  const execution = useCodexExecution(serverThreadId, selection.store);
  const followUpQueue = useFollowUpQueue(selection.selectedId, selection.store);
  const goal = useThreadGoal(serverThreadId, selection.store);
  const [forkingMessageId, setForkingMessageId] = useState("");
  const [editingMessage, setEditingMessage] = useState<SessionMessage | null>(null);
  const editingMessageRef = useRef<SessionMessage | null>(null);
  const [historyEdit, setHistoryEdit] = useState<{ threadId: string; revision: number } | null>(null);
  const userInputRequest = selection.store.get(serverThreadId).userInputRequest;
  const [userInputBusy, setUserInputBusy] = useState(false);
  const [userInputError, setUserInputError] = useState("");
  const realtimeRecoveryRef = useRef<{ threadId: string; task: Promise<boolean> } | null>(null);
  const contextManagement = useContextManagement(serverThreadId, selection.store);
  const catalog = useConversationCatalog(initial, selection, contextManagement.status.model);
  const model = useConversationModel(selection, catalog, contextManagement, execution.status, editingMessageRef, conversationScope);
  const { stageUnrecordedModel, prepareSend, visibleModel, visibleEffort, controls } = model;

  const cancelEditMessage = useCallback(() => {
    editingMessageRef.current = null;
    setEditingMessage(null);
  }, []);

  const { waitForThread, openNewSession, prepareDesktopConversation, renameSession, renaming } = useConversationDrafts(
    selection,
    catalog,
    contextManagement,
    model,
    cancelEditMessage
  );
  const { localSendVersion, markLocalSend, sendDirectMessage, retryPendingMessage, retryingMessageId, handleDeliveryEvent } =
    useConversationDelivery(selection, catalog, execution, model, waitForThread, conversationScope);

  const resolveUserInput = useCallback(
    (threadId: string, requestId: string | number, remote = false) => {
      selection.store.update(
        threadId,
        current => ({
          userInputRequest: String(current.userInputRequest?.requestId) === String(requestId) ? null : current.userInputRequest,
        }),
        remote
      );
    },
    [selection.store]
  );

  const answerUserInput = useCallback(
    async (answers: Record<string, { answers: string[] }>) => {
      const request = userInputRequest;
      if (!request || userInputBusy) return false;
      setUserInputBusy(true);
      setUserInputError("");
      try {
        await executionApi.answerUserInput(request.threadId, request.requestId, answers);
        resolveUserInput(request.threadId, request.requestId);
        return true;
      } catch (error) {
        setUserInputError(error instanceof Error ? error.message : "提交失败，请重试");
        const id = selection.selectedIdRef.current;
        if (id && !isPendingThread(id)) await selection.loadSession(id);
        return false;
      } finally {
        setUserInputBusy(false);
      }
    },
    [selection.loadSession, selection.selectedIdRef, resolveUserInput, userInputBusy, userInputRequest]
  );

  const syncLocation = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const requestedArchived = params.get("archived") === "1";
    if (requestedArchived !== catalog.archivedView) {
      await catalog.setArchiveViewMode(requestedArchived);
      return;
    }
    const requestedId = params.get("thread") || "";
    const currentId = selection.selectedIdRef.current;
    if (!requestedId) {
      if (currentId) selection.clearSelection();
      await catalog.refreshSessions(false, undefined, false);
      return;
    }
    if (requestedId !== currentId) {
      await selection.adoptSelection(requestedId);
    } else {
      await selection.loadSession(requestedId);
    }
    await catalog.refreshSessions(false, requestedId, false);
  }, [
    catalog.archivedView,
    catalog.refreshSessions,
    catalog.setArchiveViewMode,
    selection.adoptSelection,
    selection.clearSelection,
    selection.loadSession,
    selection.selectedIdRef,
  ]);

  const syncLocationRef = useRef(syncLocation);
  syncLocationRef.current = syncLocation;
  const locationKeyRef = useRef("");
  locationKeyRef.current = conversationLocationKey();

  useEffect(() => {
    const handleNavigation = () => {
      const nextLocationKey = conversationLocationKey();
      if (nextLocationKey === locationKeyRef.current) return;
      locationKeyRef.current = nextLocationKey;
      void syncLocationRef.current();
    };
    window.addEventListener("popstate", handleNavigation);
    window.addEventListener("negus:navigate", handleNavigation);
    return () => {
      window.removeEventListener("popstate", handleNavigation);
      window.removeEventListener("negus:navigate", handleNavigation);
    };
  }, []);

  const setGoal = async (objective: string, attachments: MediaFile[] = [], appendTranscript = true) => {
    const requestedId = selection.selectedIdRef.current;
    const threadId = await waitForThread(requestedId, true);
    if (!threadId || selection.selectedIdRef.current !== threadId) return false;
    try {
      if (!execution.status.active) {
        await stageUnrecordedModel(threadId);
      }
      if (selection.selectedIdRef.current !== threadId) return false;
      const message = appendTranscript
        ? { ...createOptimisticMessage("/goal " + objective, attachments, createSubmissionId()), source: "native-goal" }
        : null;
      if (message) {
        selection.addOptimisticMessage(threadId, message);
        markLocalSend();
      }
      let failure = "目标设置未确认";
      const result = await goal
        .update(
          {
            objective,
            status: "active",
            attachmentIds: attachments.map(file => file.id),
            ...(message ? { submissionId: message.submissionId } : {}),
          },
          threadId
        )
        .catch(reason => {
          failure = (reason instanceof Error ? reason.message : String(reason)) || failure;
          return null;
        });
      if (!result) {
        if (message) selection.updateOptimisticMessage(threadId, message.id, { deliveryState: "failed", deliveryError: failure });
        return false;
      }
      void catalog.refreshSessions(false, threadId, false);
      return true;
    } catch (error) {
      if (selection.selectedIdRef.current === threadId) selection.setSessionError(presentConversationError(error));
      return false;
    }
  };

  const sendMessage = async (
    text: string,
    attachments: MediaFile[] = [],
    preparedThread?: string,
    finishUpload?: (submissionId: string) => Promise<MediaFile[]>
  ) => {
    const sendThread = preparedThread || (await prepareSend());
    if (!sendThread) return false;
    const target = editingMessageRef.current;
    if (!target) return sendDirectMessage(text, attachments, { preparedThread: sendThread, finishUpload });
    const threadId = selection.selectedIdRef.current;
    if (!threadId || !target.turnId || target.role !== "user" || execution.status.active || selection.session?.archived) return false;
    setForkingMessageId(target.id);
    try {
      await conversationApi.revert(threadId, target.protocolTurnId || target.turnId);
      selection.store.clearCompletedMessages(threadId);
      selection.cancelSessionLoad(threadId);
      setHistoryEdit(previous => ({ threadId, revision: (previous?.revision || 0) + 1 }));
      selection.updateCurrentSession(threadId, current => {
        const index = current.messages.findIndex(message => message.id === target.id);
        return { ...current, contentVersion: undefined, messages: index < 0 ? current.messages : current.messages.slice(0, index) };
      });
      cancelEditMessage();
      return await sendDirectMessage(text, attachments);
    } finally {
      setForkingMessageId("");
    }
  };

  const beginEditMessage = useCallback(
    (message: SessionMessage) => {
      if (message.role !== "user" || !message.turnId || selection.session?.archived) return;
      editingMessageRef.current = message;
      setEditingMessage(message);
    },
    [selection.session?.archived]
  );

  useEffect(() => {
    if (editingMessageRef.current) cancelEditMessage();
  }, [selection.selectedId, cancelEditMessage]);

  const forkFromMessage = useCallback(
    async (message: SessionMessage) => {
      const threadId = selection.selectedIdRef.current;
      if (
        !threadId ||
        !message.turnId ||
        (execution.status.active && (!execution.status.turnId || message.turnId === execution.status.turnId)) ||
        selection.session?.archived
      )
        return false;
      setForkingMessageId(message.id);
      try {
        return await catalog.forkSession(threadId, message.turnId);
      } finally {
        setForkingMessageId("");
      }
    },
    [catalog.forkSession, execution.status.active, execution.status.turnId, selection.selectedIdRef, selection.session?.archived]
  );

  const queueMessage = async (text: string, attachments: MediaFile[] = [], finishUpload?: (id: string) => Promise<MediaFile[]>) => {
    const messageText = text.trim();
    if ((!messageText && !attachments.length) || !(await prepareSend(true))) return false;
    const settings = { model: visibleModel, reasoningEffort: visibleEffort };
    return followUpQueue.enqueue(messageText, attachments, selection.selectedId, settings, finishUpload, waitForThread);
  };

  const review = useCallback(async () => {
    const threadId = selection.selectedIdRef.current;
    if (!threadId || execution.status.active || selection.session?.archived) return false;
    try {
      await executionApi.review(threadId);
      await execution.refreshStatus(undefined, true);
      return true;
    } catch {
      return false;
    }
  }, [execution.refreshStatus, execution.status.active, selection.selectedIdRef, selection.session?.archived]);

  const onSessionsChanged = useCallback(
    (threadId?: string | string[]) => {
      window.dispatchEvent(new Event("negus:directory-changed"));
      return catalog.refreshSessions(false, typeof threadId === "string" ? threadId : undefined, false);
    },
    [catalog.refreshSessions]
  );

  const handleEvent = useCallback(
    (event: ProjectEvent) => {
      if (!selection.store.acceptEvent(event)) return;
      if (event.type === "assistant_message_completed") selection.store.completeMessage(event.threadId, event.message);
      const previousStatus = event.type === "execution_status" ? selection.store.get(event.threadId).executionStatus : null;
      execution.handleEvent(event);
      const statusChanged =
        event.type === "execution_status" && (previousStatus?.phase !== event.phase || previousStatus?.turnId !== event.turnId);
      if (event.type === "execution_status" && event.threadId !== selection.selectedIdRef.current) {
        selection.store.update(event.threadId, { executionStatus: event }, true);
        if (statusChanged && terminalPhases.has(event.phase)) {
          selection.store.freshBodies.add(event.threadId);
          selection.store.invalidate(event.threadId, false);
        }
      }
      if (["employee_status", "employee_message_completed", "employee_turn_completed"].includes(event.type))
        window.dispatchEvent(new Event("negus:directory-changed"));
      const acceptedQueueItem = followUpQueue.handleEvent(event);
      goal.handleEvent(event);
      if (event.type === "context_status") contextManagement.handleEvent(event);
      handleDeliveryEvent(event, acceptedQueueItem);
      if (statusChanged && event.phase === "completed") contextManagement.completeSettings(event.threadId);
      if (event.type === "user_input_requested") {
        if (event.threadId === selection.selectedIdRef.current) setUserInputError("");
        selection.store.invalidate(event.threadId, false);
        selection.store.update(event.threadId, { userInputRequest: event.request }, true);
      }
      if (event.type === "user_input_resolved") resolveUserInput(event.threadId, event.requestId, true);
    },
    [
      contextManagement.handleEvent,
      contextManagement.completeSettings,
      execution.handleEvent,
      followUpQueue.handleEvent,
      goal.handleEvent,
      selection.store,
      selection.selectedIdRef,
      resolveUserInput,
      handleDeliveryEvent,
    ]
  );
  const recoverRealtime = useCallback(
    (_reason: RealtimeRecoveryReason) => {
      const threadId = selection.selectedIdRef.current;
      const pending = realtimeRecoveryRef.current;
      if (pending?.threadId === threadId) return pending.task;
      window.dispatchEvent(new Event("negus:realtime-recovered"));
      const task = (async () => {
        const session =
          threadId && !isPendingThread(threadId) ? selection.loadSession(threadId, { recovery: true }) : Promise.resolve(false);
        const [, result] = await Promise.allSettled([onSessionsChanged(), session]);
        return result.status === "fulfilled" && result.value === true;
      })();
      realtimeRecoveryRef.current = { threadId, task };
      void task.finally(() => {
        if (realtimeRecoveryRef.current?.task === task) realtimeRecoveryRef.current = null;
      });
      return task;
    },
    [onSessionsChanged, selection.loadSession, selection.selectedIdRef]
  );
  const connected = useConversationEvents(
    onSessionsChanged,
    handleEvent,
    recoverRealtime,
    selection.selectedId,
    execution.status.active,
    execution.status.phase === "submitted"
  );

  return {
    store: selection.store,
    project: catalog.project,
    sessions: catalog.sessions,
    archivedView: catalog.archivedView,
    selectedId: selection.selectedId,
    composerKey: selection.composerKey,
    session: selection.session,
    cachedSessions: selection.cachedSessions,
    loadingList: catalog.loadingList,
    initialSyncReady: catalog.initialSyncReady,
    loadingSession: selection.loadingSession,
    loadingOlder: selection.loadingOlder,
    syncing: selection.syncing,
    contentSyncState: selection.contentSyncState,
    connected,
    listError: catalog.listError,
    sessionError: selection.sessionError,
    selectSession: selection.selectSession,
    createSession: catalog.createSession,
    openNewSession,
    creating: catalog.creating,
    setArchiveViewMode: catalog.setArchiveViewMode,
    archiveSession: catalog.archiveSession,
    unarchiveSession: catalog.unarchiveSession,
    archiveBusyIds: catalog.archiveBusyIds,
    ...controls,
    forkFromMessage,
    forkingMessageId,
    editingMessage,
    editingMessageId: editingMessage?.id || "",
    retryPendingMessage,
    retryingMessageId,
    localSendVersion,
    historyEdit,
    beginEditMessage,
    cancelEditMessage,
    renameSession,
    renaming,
    loadOlder: selection.loadOlder,
    executionStatus: execution.status,
    streamingText: execution.streamingText,
    commentaryText: execution.commentaryText,
    contextStatus: contextManagement.status,
    contextReady: contextManagement.ready,
    prepareSend,
    sending: execution.sending,
    sendingSlow: execution.sendingSlow,
    sendMessage,
    prepareDesktopConversation,
    queueMessage,
    queueItems: followUpQueue.items,
    queueLoading: followUpQueue.loading,
    queueBusy: followUpQueue.busy,
    queueError: followUpQueue.error,
    removeQueueItem: followUpQueue.remove,
    moveQueueItem: followUpQueue.move,
    retryQueueItem: followUpQueue.retry,
    sendQueueItem: followUpQueue.sendNow,
    interrupt: () =>
      !execution.status.active && goal.goal?.status === "active"
        ? goal.update({ status: "paused" }).then(Boolean)
        : execution.interrupt(goal.reportPauseWarning),
    userInputRequest,
    userInputBusy,
    userInputError,
    answerUserInput,
    review,
    compactContext: contextManagement.compact,
    setAutoCompactThreshold: contextManagement.setThreshold,
    goal: goal.goal,
    goalBusy: goal.busy,
    goalError: goal.error,
    setGoal,
    editGoal: (objective: string) => setGoal(objective, [], false),
    changeGoalStatus: async (status: "active" | "paused") => {
      const threadId = selection.selectedIdRef.current;
      if (status === "active") {
        try {
          if (!execution.status.active) {
            await stageUnrecordedModel(threadId);
          }
          if (selection.selectedIdRef.current !== threadId) return false;
        } catch (error) {
          if (selection.selectedIdRef.current === threadId) selection.setSessionError(presentConversationError(error));
          return false;
        }
      }
      return Boolean(await goal.update({ status }, threadId));
    },
    clearGoal: () => goal.clear(),
    archivedByThread: catalog.archivedByThread,
    refresh: () => onSessionsChanged(),
  };
}
