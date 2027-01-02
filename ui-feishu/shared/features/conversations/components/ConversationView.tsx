import { useMessageMotion } from "../../../shared/hooks/useMessageMotion";
import { useMessageLocation } from '../hooks/useMessageLocation';
import { MessageRow, MessageViewport } from './MessageViewport';
import { useLatencyBody } from "../realtime/latencyReceipts";
import { OccupationNotice } from "./OccupationNotice";
import { terminalPhases } from "../../../../../windows/server/execution/turn-phases.mjs";
import { executionHandoff } from "../state/executionHandoff";
import { useCallback, Fragment, type ReactNode, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { CircleAlert, CalendarClock, Check, Clock3, LoaderCircle, Target } from "lucide-react";
import { Avatar } from "../../../components/Avatar";
import { useReturnToBottom } from "../../../components/JumpToLatest/useReturnToBottom";
import type { ContentSyncState, SessionDetail, SessionMessage } from "../model/types";
import { MessageActions } from "./MessageActions";
import { CollapsedMarkdown, ContentRenderer } from "../rendering/ContentRenderer";
import { presentConversationMessage } from "../rendering/heartbeatMessage";
import { executionNotices } from "../../execution/model/notices";
import { ExecutionNotice, ExecutionTimeline } from "../../execution/components/ExecutionTimeline";
import { modelSwitchNotice } from "../model/providerSwitchText";
import type { ExecutionStatus } from "../../execution/model/types";
import type { ContextStatus } from "../../context-management/model/types";
import { formatConversationTimestamp } from "../../../shared/format/dateTime";
import { projectTranscript } from "../state/liveTranscript";
import { compareMessageTime } from "../state/historyMerge";
import styles from "./ConversationView.module.css";
import type { ThreadGoal } from "../../goals/model/types";
import { completedGoalMessageId } from "../../goals/model/completedGoal";
import { composeForwardedMessages, forwardableMessage } from "../state/forwardMessages";

const messageListKey = (message: SessionMessage, aliases?: ReadonlyMap<string, string>) => (
  message.role === "user" && message.submissionId
    ? `submission:${message.queueSubmissionId || aliases?.get(message.submissionId) || message.submissionId}`
    : message.itemId || message.id
);

export function Message({
  message,
  assistantId,
  onQuote,
  quoteDisabled = false,
  forkable = false,
  forkDisabled = false,
  forking = false,
  onFork,
  editable = false,
  editDisabled = false,
  editing = false,
  onEdit,
  retryable = false,
  retrying = false,
  onRetry,
  shareable = false,
  threadId = "",
  groupShare,
  executionStatus,
  executionPlaceholder = false,
  compaction,
  failureReported = false,
  completedGoal,
  saved,
  queued = false,
  liveTurnId,
  actions,
  onSelect,
  selectDisabled = false,
}: {
  message: SessionMessage;
  assistantId?: string;
  onQuote?: () => void;
  quoteDisabled?: boolean;
  forkable?: boolean;
  forkDisabled?: boolean;
  forking?: boolean;
  onFork?: () => Promise<boolean>;
  editable?: boolean;
  editDisabled?: boolean;
  editing?: boolean;
  onEdit?: () => void;
  retryable?: boolean;
  retrying?: boolean;
  onRetry?: () => Promise<boolean>;
  shareable?: boolean;
  threadId?: string;
  groupShare?: { roomId: string; agentId: string };
  executionStatus?: ExecutionStatus;
  compaction?: ContextStatus;
  executionPlaceholder?: boolean;
  failureReported?: boolean;
  completedGoal?: ThreadGoal | null;
  saved?: boolean;
  queued?: boolean;
  liveTurnId?: string;
  actions?: ReactNode;
  onSelect?: () => void;
  selectDisabled?: boolean;
}) {
  const presentation = presentConversationMessage(message);
  const shown = presentation.message;
  const heartbeatUser = presentation.user;
  const assistantText = presentation.assistantText;
  const copyText = heartbeatUser?.instructions ?? assistantText ?? message.text;
  const richBlocks = message.blocks?.some((block) => block.type !== "markdown") ?? false;
  const formattedTime = queued ? "等候中" : formatConversationTimestamp(message.createdAt);
  const own = message.role === "user" && !message.displaySourceAgentId;
  const liveUser = own && !queued && Boolean(liveTurnId) && Boolean(message.submissionId);
  const accepted = liveUser && !message.deliveryState && (message.protocolTurnId || message.turnId) === liveTurnId;
  const sender = message.displaySourceAgentId || message.authorId || assistantId || "assistant";
  const reserveTimestamp = !executionPlaceholder && (message.role === "assistant" || Boolean(message.displaySourceAgentId));
  const bodyRef = useLatencyBody(threadId, message, !executionPlaceholder &&
    message.role === "assistant" && Boolean(shown.text?.trim() || shown.blocks?.some(block => block.type === "markdown" && block.text.trim())));
  if (assistantText === "" && !executionStatus && !executionPlaceholder && !richBlocks) return null;
  return (
    <><article data-submitting={own && !queued && (message.deliveryState === "preparing" || message.deliveryState === "sending") || undefined} className={`${styles.message} ${own ? styles.user : styles.assistant}`}>
      <Avatar name={own ? (message.authorName || "我") : message.authorName || ""} agentId={own ? undefined : sender} />
      {message.authorName ? <span className={styles.authorName}>{message.authorName}</span> : null}
      {formattedTime || reserveTimestamp ? (
        <time className={styles.timestamp} dateTime={queued ? undefined : message.createdAt} aria-hidden={!formattedTime}>
          {formattedTime || "\u00a0"}
        </time>
      ) : null}
      {heartbeatUser ? (
        <div className={styles.heartbeatLabel}>
          <CalendarClock aria-hidden="true" />
          <span>由已安排任务发送</span>
        </div>
      ) : null}
      {!executionPlaceholder ? <div ref={bodyRef} data-message-body={own ? "out" : "in"} className={`${styles.body} ${own ? styles.userBubble : styles.assistantBody}`}>
        {!queued && message.modelSwitchState !== "switching" && message.deliveryState === "pending" && !message.deliveryError ? <Clock3 className={styles.waiting} role="status" aria-label="正在确认指令是否已送达" /> : null}
        {message.modelSwitchState !== "switching" && (message.deliveryState === "sending" || (liveUser && message.deliveryState === "preparing")) ? <LoaderCircle className={liveUser ? styles.liveSending : styles.sending} role="status" aria-label="发送中" /> : null}
        {accepted ? <Check className={styles.waiting} role="img" aria-label="已受理" /> : null}
        {heartbeatUser ? <CollapsedMarkdown text={heartbeatUser.instructions} /> : <ContentRenderer message={shown} threadId={threadId} />}
        {message.deliveryState === "occupied" ? <CircleAlert className={styles.waiting} color="var(--color-danger, #e86262)" role="img" aria-label="未发送" /> : null}
      </div> : null}
      {!executionPlaceholder ? (
        <div className={styles.actionRow}>
          {actions ?? <MessageActions
            onSelect={onSelect}
            selectDisabled={selectDisabled}
            onQuote={onQuote}
            quoteDisabled={quoteDisabled}
            text={copyText}
            forkable={forkable}
            forkDisabled={forkDisabled}
            forking={forking}
            onFork={onFork}
            editable={editable}
            editDisabled={editDisabled}
            editing={editing}
            onEdit={onEdit}
            retryable={retryable}
            retrying={retrying}
            onRetry={onRetry}
            shareable={shareable}
            threadId={threadId}
            groupShare={groupShare}
            messageId={message.id}
          />}
          {completedGoal ? <span className={styles.goalAchieved} aria-label="目标达成结果"><Target aria-hidden="true" />已在 {Math.floor(completedGoal.timeUsedSeconds)} 秒内达成目标</span> : null}
        </div>
      ) : null}
      {executionPlaceholder && completedGoal ? <span className={styles.goalAchieved} aria-label="目标达成结果"><Target aria-hidden="true" />已在 {Math.floor(completedGoal.timeUsedSeconds)} 秒内达成目标</span> : null}
      {executionStatus ? (
        <ExecutionTimeline status={executionStatus} compaction={compaction} />
      ) : null}
    </article>
    {message.deliveryState === "pending" && message.deliveryError ? <ExecutionNotice text={message.deliveryError} /> : null}
    {message.deliveryState === "failed" && !failureReported && message.modelSwitchState !== "failed"
      ? <ExecutionNotice text={message.deliveryError || "发送失败"} /> : null}
    {message.blocks?.map(block => block.type === "file" && block.file?.readStatus === "failed"
      ? <ExecutionNotice key={block.id} text={block.file.readError || "读取失败"} /> : null)}</>
  );
}

function ModelSwitchNotice({ message }: { message: SessionMessage }) {
  const state = message.deliveryState === "failed" ? "failed" : message.modelSwitchState;
  const switching = state === "switching";
  const notice = modelSwitchNotice(message.modelSwitch || "", state);
  return <div role="status" className={styles.modelSwitch}>
    {switching ? <LoaderCircle aria-hidden="true" /> : null}
    {notice}{state === "failed" && message.deliveryError && message.deliveryError !== notice ? `：${message.deliveryError}` : null}
  </div>;
}

export interface ConversationViewHandle {
  composeForward: (source: string, selected: ReadonlySet<string>) => { text: string; hasAttachments: boolean };
}

interface ConversationViewProps {
  ref?: Ref<ConversationViewHandle>;
  selectedMessages?: ReadonlySet<string> | null;
  onSelectMessage?: (id: string) => void;
  assistantName?: string;
  assistantId?: string;
  onQuoteMessage?: (message: SessionMessage) => void;
  queue?: ReactNode;
  queueRowIds?: ReadonlyMap<string, string>;
  queuedMessages?: { message: SessionMessage; content: ReactNode; waiting: boolean }[];
  completedGoal?: ThreadGoal | null;
  active?: boolean;
  viewingFiles?: boolean;
  session: SessionDetail | null;
  loading: boolean;
  contentSyncState: ContentSyncState;
  loadingOlder: boolean;
  error: string;
  preparationError?: string;
  listAvailable: boolean;
  executionStatus: ExecutionStatus;
  contextStatus: ContextStatus;
  onLoadOlder: () => Promise<void>;
  onForkMessage: (message: SessionMessage) => Promise<boolean>;
  forkingMessageId: string;
  onEditMessage: (message: SessionMessage) => void;
  editingMessageId: string;
  onRetryMessage: (message: SessionMessage) => Promise<boolean>;
  retryingMessageId: string;
}

type ConversationItem = {
  id: string;
  message: SessionMessage;
  execution: boolean;
  executionPlaceholder?: boolean;
  local?: boolean;
  content?: ReactNode;
  waiting?: boolean;
};

export function ConversationView({
  ref,
  selectedMessages,
  onSelectMessage,
  assistantName,
  assistantId,
  onQuoteMessage,
  queue,
  queueRowIds,
  queuedMessages = [],
  completedGoal,
  active = true,
  viewingFiles = false,
  session,
  loading,
  contentSyncState,
  loadingOlder,
  error,
  preparationError,
  listAvailable,
  executionStatus,
  contextStatus,
  onLoadOlder,
  onForkMessage,
  forkingMessageId,
  onEditMessage,
  editingMessageId,
  onRetryMessage,
  retryingMessageId,
  }: ConversationViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const openedThreadRef = useRef("");
  const getScrollElement = useCallback(() => scrollRef.current, []);
  const scrollToBottom = useCallback(() => {
    const root = scrollRef.current;
    if (root) root.scrollTop = root.scrollHeight;
  }, []);
  const { visible, stickToBottomRef: followBottomRef, onScroll, returnToBottom } = useReturnToBottom({
    active, getScrollElement, scrollToBottom, isStreaming: executionStatus.active, promptDistance: 2,
  });
  const returnButtonThread = visible ? session?.threadId || "" : "";
  const [unreadThread, setUnreadThread] = useState("");
  const lastMessage = session?.messages.at(-1)?.id;
  const previousMessage = useRef(lastMessage);
  useLayoutEffect(() => {
    if (followBottomRef.current || !active || !returnButtonThread) setUnreadThread("");
    else if (lastMessage && previousMessage.current !== lastMessage && returnButtonThread === session?.threadId) {
      setUnreadThread(returnButtonThread);
    }
    previousMessage.current = lastMessage;
  }, [active, lastMessage, returnButtonThread, session?.threadId]);
  const loadingOlderThreadsRef = useRef(new Set<string>());
  const olderLoadTimersRef = useRef(new Map<string, number>());
  const messages = session?.messages || [];
  const currentSessionRef = useRef(session);
  currentSessionRef.current = session;
  const contentSyncStateRef = useRef(contentSyncState);
  contentSyncStateRef.current = contentSyncState;
  const onLoadOlderRef = useRef(onLoadOlder);
  onLoadOlderRef.current = onLoadOlder;
  const locationParams = new URLSearchParams(window.location.search);
  const agentScoped = Boolean(locationParams.get("agent"));
  const employeeScoped = Boolean(locationParams.get("employee"));
  const executionMatchesSession = executionStatus.threadId === session?.threadId;
  const completedExecution = terminalPhases.has(executionStatus.phase);
  const compacting = contextStatus.threadId === session?.threadId && contextStatus.phase === "compacting";
  const handoff = executionHandoff(session?.threadId || "", messages, executionStatus);
  const showExecution = handoff.showExecution && !compacting;
  const waitingForReply = showExecution && handoff.waitingForReply;
  const liveTurn = handoff.showExecution && executionStatus.active && !completedExecution;
  const transcript = projectTranscript({
    messages,
    turnId: executionMatchesSession ? executionStatus.turnId || "" : "",
    active: liveTurn || compacting,
    retainPlaceholder: waitingForReply || (showExecution && (Boolean(executionStatus.notices?.length) || (completedExecution && executionStatus.phase !== "completed"))),
    showExecution,
  });
  const link = useMessageLocation(active ? session?.threadId || "" : "", transcript.persisted, scrollRef, followBottomRef);
  const executionOn = (message: SessionMessage) => showExecution && message.id === transcript.executionMessageId;
  const executionAnchor = executionMatchesSession && executionStatus.turnId ? messages.filter(message => (
    message.role === "assistant" && message.phase === "commentary"
    && (message.protocolTurnId || message.turnId) === executionStatus.turnId
  )).at(-1) : undefined;
  const queueRows = queuedMessages
    .map(({ message, content, waiting }) => ({ local: true, id: `message:${messageListKey(message)}`, message, content, waiting, execution: false }));
  const visibleItems = ([
    ...link.rows.map((message) => ({
      id: `message:${messageListKey(message)}`,
      message,
      execution: executionOn(message),
    })),
    ...(transcript.placeholder ? [{
      id: "message:execution-placeholder",
      message: { ...transcript.placeholder, authorName: assistantName,
        createdAt: liveTurn || compacting ? undefined : (completedExecution && executionStatus.updatedAt) || executionAnchor?.createdAt || executionStatus.startedAt || undefined },
      execution: showExecution,
      executionPlaceholder: true,
      local: true,
    }] : []),
    ...queueRows.filter(row => !row.waiting),
  ] as ConversationItem[]).sort((a, b) => {
    if ((liveTurn || compacting) && a.executionPlaceholder !== b.executionPlaceholder) return a.executionPlaceholder ? 1 : -1;
    return compareMessageTime(a.message, b.message);
  }).concat(queueRows.filter(row => row.waiting));
  const rowKey = (item: ConversationItem) => item.message.role === "user"
    ? `message:${messageListKey(item.message, queueRowIds)}` : item.id;
  useMessageMotion(scrollRef, active && !loading ? session?.threadId || "" : "",
    visibleItems.map(item => ({ id: item.message.id, key: rowKey(item), progress: item.executionPlaceholder, createdAt: item.message.createdAt })), followBottomRef);
  // A failed submission can already have several assistant messages. Place its notice after the last one.
  const notices = new Map<string, string>();
  const lastByTurn = new Map<string, string>();
  const reported = visibleItems.some(item => item.execution) ? executionNotices(executionStatus) : [];
  for (const item of visibleItems) {
    const turn = item.message.protocolTurnId || item.message.turnId;
    if (turn) lastByTurn.set(turn, item.id);
  }
  for (const { message, id } of visibleItems) {
    if (message.deliveryState !== "failed" || message.modelSwitchState === "failed") continue;
    const turn = message.protocolTurnId || message.turnId;
    const reason = message.deliveryError || "发送失败";
    if (turn && turn === executionStatus.turnId && reported.includes(reason)) continue;
    notices.set((turn && lastByTurn.get(turn)) || id, reason);
  }
  const contextError = contextStatus.threadId === session?.threadId && contextStatus.phase === "failed" && contextStatus.message;
  const goalMessageId = completedGoalMessageId(visibleItems.map(item => {
    const message = item.message;
    return message.turnId === executionStatus.turnId && executionStatus.phase === "completed"
      ? { ...message, turnStatus: "completed" }
      : message;
  }), completedGoal);
  useImperativeHandle(ref, () => ({
    composeForward: (source, selected) => composeForwardedMessages(source, visibleItems.filter(item => !item.executionPlaceholder), selected),
  }));
  // 只补旧首行之前新增的高度，保留请求期间手指或滚轮的位移。
  const firstRow = useRef<{ thread: string; id: string } | null>(null);
  const firstId = visibleItems[0]?.message.id;
  useLayoutEffect(() => {
    const previous = firstRow.current;
    const thread = session?.threadId;
    firstRow.current = active && thread && firstId ? { thread, id: firstId } : null;
    const root = scrollRef.current;
    if (!root || !firstRow.current || !previous || previous.thread !== thread ||
        previous.id === firstId || followBottomRef.current) return;
    const first = root.querySelector<HTMLElement>("[data-message-id]");
    const old = root.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(previous.id)}"]`);
    if (first && old) root.scrollTop += old.getBoundingClientRect().top - first.getBoundingClientRect().top;
  }, [active, session?.threadId, firstId, followBottomRef]);

  useLayoutEffect(() => {
    if (!active) {
      if (!viewingFiles) openedThreadRef.current = "";
      return;
    }
    const threadId = session?.threadId;
    const root = scrollRef.current;
    if (!threadId || loading || !root || openedThreadRef.current === threadId) return;
    if (!link.key) returnToBottom();
    openedThreadRef.current = threadId;
  }, [active, viewingFiles, loading, session?.threadId, returnToBottom]);

  useEffect(() => {
    if (!active) return undefined;
    const root = scrollRef.current;
    if (!root) return;
    let disposed = false;
    const onScroll = () => {
      if (link.positioned.current === root.scrollTop) return;
      link.positioned.current = null;
      const currentSession = currentSessionRef.current;
      const threadId = currentSession?.threadId || "";
      const pendingTimer = threadId ? olderLoadTimersRef.current.get(threadId) : undefined;
      if (pendingTimer !== undefined && root.scrollTop > 140) {
        window.clearTimeout(pendingTimer);
        olderLoadTimersRef.current.delete(threadId);
        loadingOlderThreadsRef.current.delete(threadId);
        return;
      }
      if (threadId && loadingOlderThreadsRef.current.has(threadId)) {
        return;
      }
      if (
        !threadId
        || root.scrollTop > 140
        || !currentSession?.hasMore
        || contentSyncStateRef.current === "recovering"
      ) return;
      loadingOlderThreadsRef.current.add(threadId);
      const timer = window.setTimeout(() => {
        olderLoadTimersRef.current.delete(threadId);
        const latestSession = currentSessionRef.current;
        if (disposed || !active || latestSession?.threadId !== threadId || root.scrollTop > 140 || !latestSession?.hasMore) {
          loadingOlderThreadsRef.current.delete(threadId);
          return;
        }
        void onLoadOlderRef.current().finally(() => {
          loadingOlderThreadsRef.current.delete(threadId);
        });
      }, 140);
      olderLoadTimersRef.current.set(threadId, timer);
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      disposed = true;
      root.removeEventListener("scroll", onScroll);
      const threadId = session?.threadId || "";
      const pending = threadId ? olderLoadTimersRef.current.get(threadId) : undefined;
      if (pending !== undefined) {
        window.clearTimeout(pending);
        olderLoadTimersRef.current.delete(threadId);
        loadingOlderThreadsRef.current.delete(threadId);
      }
    };
  }, [active]);

  return (
    <MessageViewport label="真实项目对话" scrollRef={scrollRef} onScroll={onScroll}
      edges={{ hasOlder: loadingOlder || session?.hasMore }}
      jump={{
        label: unreadThread === session?.threadId ? "有新消息" : "回到底部",
        visible: Boolean(session?.threadId && returnButtonThread === session.threadId),
        onClick: returnToBottom,
      }}
      overlays={<>
      {loadingOlder ? <div className={styles.older} role="status" aria-label="正在加载更早消息"><LoaderCircle aria-hidden="true" /></div> : null}
      {link.error ? <div role="alert" className={styles.linkError}>未找到这条消息，请检查链接和对话访问权限。</div> : null}
      </>}>
        {!loading && !error && !session && listAvailable ? <div className={styles.state}>当前项目暂无可显示对话</div> : null}
        {session ? (
          <>
            {visibleItems.map((item) => (
              <Fragment key={rowKey(item)}>
                <MessageRow id={item.message.id} selectionId={item.id} onSelect={onSelectMessage}
                  selected={selectedMessages && !item.executionPlaceholder && forwardableMessage(item.message).text.trim() ? selectedMessages : null}>
                  <Message saved={!item.local} queued={item.waiting} actions={item.content} failureReported
                        message={item.message}
                        assistantId={assistantId}
                        liveTurnId={liveTurn ? executionStatus.turnId : undefined}
                        onSelect={!selectedMessages && !item.executionPlaceholder && forwardableMessage(item.message).text.trim() ? () => onSelectMessage?.(item.id) : undefined}
                        onQuote={!session.archived && onQuoteMessage ? () => onQuoteMessage(item.message) : undefined}
                        completedGoal={item.message.id === goalMessageId ? completedGoal : null}
                        forkable={item.message.role === "assistant"
                          && !session?.archived}
                        forking={forkingMessageId === item.message.id}
                        onFork={() => onForkMessage(item.message)}
                        editable={item.message.role === "user"
                          && !session?.archived}
                        editing={editingMessageId === item.message.id}
                        onEdit={() => onEditMessage(item.message)}
                        retryable={item.message.deliveryState === "pending" || item.message.deliveryState === "failed" || item.message.modelSwitchState === "failed"}
                        retrying={retryingMessageId === item.message.id}
                        onRetry={() => onRetryMessage(item.message)}
                        shareable={agentScoped
                          && !employeeScoped
                          && item.message.role === "assistant"
                          && !session?.archived}
                        threadId={session.threadId}
                        executionStatus={item.execution || (item.executionPlaceholder && compacting) ? executionStatus : undefined}
                        compaction={item.executionPlaceholder && compacting ? contextStatus : undefined}
                        executionPlaceholder={item.executionPlaceholder}
                      />
                </MessageRow>
                {notices.has(item.id) ? <ExecutionNotice text={notices.get(item.id)!} /> : null}
                {item.message.modelSwitch ? <ModelSwitchNotice message={item.message} /> : null}
              </Fragment>
            ))}
            {contextError && !reported.includes(contextError) && ![...notices.values()].includes(contextError)
              ? <ExecutionNotice text={contextError} /> : null}
            {preparationError ? <ExecutionNotice text={preparationError} /> : null}
            <OccupationNotice scope={session.threadId} messages={messages} />
            {queue}
          </>
        ) : null}
        {completedGoal && !executionStatus.active && !goalMessageId && !visibleItems.some(item => item.message.turnId) ? <div className={styles.actionRow}><span className={styles.goalAchieved} aria-label="目标达成结果"><Target aria-hidden="true" />已在 {Math.floor(completedGoal.timeUsedSeconds)} 秒内达成目标</span></div> : null}
    </MessageViewport>
  );
}
