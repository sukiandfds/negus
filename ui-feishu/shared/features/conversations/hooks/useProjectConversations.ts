import { useConversationModel } from "./useConversationModel";
import { useCallback, useEffect, useRef, useState } from "react";
import { terminalPhases } from "../../../../../windows/server/execution/turn-phases.mjs";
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
import type { ConversationStore } from "../state/conversationStore";
import { useConversationCatalog, type SharedCatalog } from "./useConversationCatalog";
import { presentConversationError, useConversationSession } from "./useConversationSession";
import { useFollowUpQueue } from "./useFollowUpQueue";
import { useThreadGoal } from "../../goals/hooks/useThreadGoal";
import { isPendingThread } from "../model/pendingThread";
import type { SessionMessage } from "../model/types";
import { createOptimisticMessage, createSubmissionId } from "../state/optimisticMessage";
import { useConversationDrafts } from "./useConversationDrafts";
import { attachmentsFromMessage, useConversationDelivery } from "./useConversationDelivery";
import { useConversationLocationSync } from "./useConversationLocationSync";

export function useProjectConversations(shared?: SharedCatalog & { store: ConversationStore; connected: boolean }) {
  const [initial] = useState(readInitialConversationState);
  const selection = useConversationSession(initial, shared?.store);
  const conversationScope = currentConversationId(selection.selectedId);
  const serverThreadId = isPendingThread(selection.selectedId) ? "" : selection.selectedId;

  const execution = useCodexExecution(serverThreadId, selection.store);
  const followUpQueue = useFollowUpQueue(selection.selectedId, selection.store);
  const goal = useThreadGoal(serverThreadId, selection.store);
  const [forkingMessageId, setForkingMessageId] = useState("");
  const [editingMessage, setEditingMessage] = useState<SessionMessage | null>(null);
  const editingMessageRef = useRef<SessionMessage | null>(null);
  const [historyEdit, setHistoryEdit] = useState<{ threadId: string; revision: number } | null>(null);
  const userInputRequest = selection.store.get(serverThreadId).userInputRequest;
  const realtimeRecoveryRef = useRef<{ threadId: string; task: Promise<boolean> } | null>(null);
  const contextManagement = useContextManagement(serverThreadId, selection.store);
  const catalog = useConversationCatalog(initial, selection, contextManagement.status.model, shared);
  const model = useConversationModel(selection, catalog, contextManagement, execution.status, editingMessageRef, conversationScope, goal.goal?.status === "active");
  const { prepareSend, visibleModel, visibleEffort, controls } = model;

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
    (threadId: string, requestId: string | number, remote = false, turnId?: string) => {
      selection.store.update(
        threadId,
        current => ({
          userInputRequest: String(current.userInputRequest?.requestId) === String(requestId) && (!turnId || current.userInputRequest?.turnId === turnId) ? null : current.userInputRequest,
        }),
        remote
      );
    },
    [selection.store]
  );

  useEffect(() => {
    if (!userInputRequest?.expiresAt) return;
    const {threadId, expiresAt} = userInputRequest;
    // Recover a missed resolution or a deadline extended on another device.
    const timer = window.setTimeout(() => {
      void executionApi.readQuestion(threadId).then(({request}) => {
        if (selection.store.get(threadId).userInputRequest === userInputRequest)
          selection.store.update(threadId, {userInputRequest:request}, true);
      }).catch(() => { /* Reconnect reloads the session. */ });
    }, Math.max(500, expiresAt - Date.now() + 100));
    return () => window.clearTimeout(timer);
  }, [selection.store, userInputRequest]);

  const answerUserInput = useCallback(
    async (answers: Record<string, { answers: string[] }>) => {
      const request = userInputRequest;
      if (!request) return false;
      try {
        await executionApi.answerUserInput(request.threadId, request.requestId, request.turnId, answers);
        resolveUserInput(request.threadId, request.requestId, false, request.turnId);
        return true;
      } catch (error) {
        if (selection.selectedIdRef.current === request.threadId) await selection.loadSession(request.threadId);
        throw error;
      }
    },
    [selection.loadSession, selection.selectedIdRef, resolveUserInput, userInputRequest]
  );

  useConversationLocationSync(selection, catalog, !shared);

  const setGoal = async (objective?: string, attachments: MediaFile[] = [], appendTranscript = true,
    queue = false, retry?: SessionMessage) => {
    const queued = queue || contextManagement.status.phase === "compacting";
    const applyChoice = appendTranscript && (queued || !execution.status.active);
    const requestedId = applyChoice ? await prepareSend(queued) : selection.selectedIdRef.current;
    if (!requestedId) return false;
    const continued = applyChoice && model.continueChoice.current === requestedId;
    if (applyChoice) model.continueChoice.current = "";
    const threadId = await waitForThread(requestedId, true);
    if (!threadId || selection.selectedIdRef.current !== threadId) return false;
    try {
      const modelSettings = applyChoice && visibleModel
        ? { model: visibleModel, reasoningEffort: visibleEffort, ...(continued && { continueCurrent: true }) } : undefined;
      if (goal.busy) return false;
      const message = appendTranscript && objective !== undefined
        ? { ...createOptimisticMessage("/goal " + objective, attachments, createSubmissionId()), source: "native-goal", sendModelSettings: modelSettings }
        : null;
      if (retry) selection.removeOptimisticMessage(threadId, retry.id);
      if (message) {
        selection.addOptimisticMessage(threadId, message);
        markLocalSend();
      }
      let failure = "目标设置未确认";
      const result = await goal
        .update(
          {
            objective, modelSettings, queue: queued,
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
      if (result === "queued" && message) selection.removeOptimisticMessage(threadId, message.id);
      if (!result) {
        if (message) selection.updateOptimisticMessage(threadId, message.id, { deliveryState: "failed", deliveryError: failure });
        return false;
      }
      void catalog.refreshSessions();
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
      return await sendDirectMessage(text, attachments, { preparedThread: threadId, finishUpload });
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

  const queueMessage = async (text: string, attachments: MediaFile[] = [], finishUpload?: (id: string) => Promise<MediaFile[]>, preparedThread?: string) => {
    const messageText = text.trim();
    if ((!messageText && !attachments.length) || !(preparedThread || await prepareSend(true))) return false;
    const continued = model.continueChoice.current === selection.selectedId;
    model.continueChoice.current = "";
    const settings = { model: visibleModel, reasoningEffort: visibleEffort, ...(continued && { continueCurrent: true }) };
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

  const onSessionsChanged = useCallback(() => {
    window.dispatchEvent(new Event("negus:directory-changed"));
    return catalog.refreshSessions();
  }, [catalog.refreshSessions]);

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
          selection.store.invalidate(event.threadId, false);
        }
      }
      if (["employee_status", "employee_message_completed", "employee_turn_completed"].includes(event.type))
        window.dispatchEvent(new Event("negus:directory-changed"));
      const acceptedQueueItem = followUpQueue.handleEvent(event);
      goal.handleEvent(event);
      if (event.type === "context_status") contextManagement.handleEvent(event);
      handleDeliveryEvent(event, acceptedQueueItem);
      if (statusChanged && terminalPhases.has(event.phase)) contextManagement.completeSettings(event.threadId);
      if (event.type === "user_input_requested") {
        selection.store.invalidate(event.threadId, false);
        selection.store.update(event.threadId, { userInputRequest: event.request }, true);
      }
      if (event.type === "user_input_resolved") resolveUserInput(event.threadId, event.requestId, true, event.turnId);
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
    execution.status.phase === "submitted",
    !shared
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
    connected: shared?.connected ?? connected,
    listError: catalog.listError,
    sessionError: selection.sessionError,
    selectSession: selection.selectSession,
    createSession: catalog.createSession,
    openNewSession,
    creating: catalog.creating,
    setArchiveViewMode: catalog.setArchiveViewMode,
    deleteSessions: catalog.deleteSessions,
    archiveSession: catalog.archiveSession,
    unarchiveSession: catalog.unarchiveSession,
    archiveBusyIds: catalog.archiveBusyIds,
    archiveError: catalog.archiveError,
    ...controls,
    forkFromMessage,
    forkingMessageId,
    editingMessage,
    editingMessageId: editingMessage?.id || "",
    retryPendingMessage: (message: SessionMessage) => message.source === "native-goal"
      ? setGoal(message.text.replace(/^\/goal\s*/iu, ""), attachmentsFromMessage(message), true, false, message)
      : retryPendingMessage(message),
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
    answerUserInput,
    review,
    compactContext: contextManagement.compact,
    setAutoCompactThreshold: contextManagement.setThreshold,
    goal: goal.goal,
    goalBusy: goal.busy,
    goalError: goal.error,
    setGoal: (objective: string, files?: MediaFile[], queue?: boolean) => setGoal(objective, files, true, queue),
    editGoal: (objective: string) => setGoal(objective, [], false),
    changeGoalStatus: async (status: "active" | "paused", queue = false) => status === "active"
      ? setGoal(undefined, [], false, queue) : Boolean(await goal.update({ status })),
    clearGoal: () => goal.clear(),
    archivedByThread: catalog.archivedByThread,
    refresh: onSessionsChanged,
  };
}
