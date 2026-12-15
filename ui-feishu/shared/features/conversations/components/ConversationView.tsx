import { useEdgeBounce } from '../../../shared/hooks/useEdgeBounce';
import { useLatencyBody } from "../realtime/latencyReceipts";
import { OccupationNotice } from "./OccupationNotice";
import { terminalPhases } from "../../../../../windows/server/execution/protocol.mjs";
import { executionHandoff } from "../state/executionHandoff";
import { Fragment, type ReactNode, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { CircleAlert, CalendarClock, Clock3, LoaderCircle, Target } from "lucide-react";
import { Avatar } from "../../../components/Avatar";
import { JumpToLatest } from "../../../components/JumpToLatest/JumpToLatest";
import type { ContentSyncState, SessionDetail, SessionMessage } from "../model/types";
import { MessageActions } from "./MessageActions";
import { CollapsedMarkdown, ContentRenderer } from "../rendering/ContentRenderer";
import { presentConversationMessage } from "../rendering/heartbeatMessage";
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

const messageListKey = (message: SessionMessage) => (
  message.role === "user" && message.submissionId
    ? `submission:${message.submissionId}`
    : message.itemId || message.id
);

export function Message({
  message,
  assistantId,
  onQuote,
  quoteDisabled = false,
  streaming = false,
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
  contextStatus,
  executionPlaceholder = false,
  failureReported = false,
  completedGoal,
  queued = false,
  actions,
  onSelect,
  selectDisabled = false,
}: {
  message: SessionMessage;
  assistantId?: string;
  onQuote?: () => void;
  quoteDisabled?: boolean;
  streaming?: boolean;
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
  contextStatus?: ContextStatus;
  executionPlaceholder?: boolean;
  failureReported?: boolean;
  completedGoal?: ThreadGoal | null;
  queued?: boolean;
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
  const sender = message.displaySourceAgentId || message.authorId || assistantId || "assistant";
  const reserveTimestamp = !executionPlaceholder && (message.role === "assistant" || Boolean(message.displaySourceAgentId));
  const bodyRef = useLatencyBody(threadId, message, !executionPlaceholder && !streaming &&
    message.role === "assistant" && Boolean(shown.text?.trim() || shown.blocks?.some(block => block.type === "markdown" && block.text.trim())));
  if (assistantText === "" && !streaming && !executionStatus && !executionPlaceholder && !richBlocks) return null;
  return (
    <><article className={`${styles.message} ${own ? styles.user : styles.assistant}`}>
      <Avatar name={own ? "我" : message.authorName || ""} agentId={own ? undefined : sender} />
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
      {!executionPlaceholder ? <div ref={bodyRef} className={`${styles.body} ${own ? styles.userBubble : styles.assistantBody}`}>
        {!queued && message.modelSwitchState !== "switching" && message.deliveryState === "pending" ? <Clock3 className={styles.waiting} role="status" aria-label="正在确认指令是否已送达" /> : null}
        {message.modelSwitchState !== "switching" && message.deliveryState === "sending" ? <LoaderCircle className={styles.sending} role="status" aria-label="发送中" /> : null}
        {streaming ? <><ContentRenderer message={shown} threadId={threadId} /><i className={styles.cursor} /></> : heartbeatUser ? <CollapsedMarkdown text={heartbeatUser.instructions} /> : <ContentRenderer message={shown} threadId={threadId} />}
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
      {executionStatus && contextStatus ? (
        <ExecutionTimeline status={executionStatus} contextStatus={contextStatus} />
      ) : null}
    </article>
    {message.deliveryState === "failed" && !failureReported && message.modelSwitchState !== "failed"
      ? <ExecutionNotice text={message.deliveryError || "发送失败"} /> : null}
    {message.blocks?.map(block => block.type === "file" && block.file?.readStatus === "failed"
      ? <ExecutionNotice key={block.id} text={block.file.readError || "读取失败"} /> : null)}</>
  );
}

function ModelSwitchNotice({ message }: { message: SessionMessage }) {
  const switching = message.modelSwitchState === "switching";
  const notice = modelSwitchNotice(message.modelSwitch || "", message.modelSwitchState);
  return <div role="status" className={styles.modelSwitch}>
    {switching ? <LoaderCircle aria-hidden="true" /> : null}
    {notice}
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
  queuedMessages?: { message: SessionMessage; content: ReactNode; waiting: boolean }[];
  completedGoal?: ThreadGoal | null;
  active?: boolean;
  session: SessionDetail | null;
  loading: boolean;
  contentSyncState: ContentSyncState;
  loadingOlder: boolean;
  error: string;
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
  streaming: boolean;
  execution: boolean;
  executionPlaceholder?: boolean;
  local?: boolean;
  content?: ReactNode;
};

export function ConversationView({
  ref,
  selectedMessages,
  onSelectMessage,
  assistantName,
  assistantId,
  onQuoteMessage,
  queue,
  queuedMessages = [],
  completedGoal,
  active = true,
  session,
  loading,
  contentSyncState,
  loadingOlder,
  error,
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
  const edgeBounce = useEdgeBounce({ hasOlder: loadingOlder || session?.hasMore });
  const followBottomRef = useRef(true);
  const previousScrollTopRef = useRef(0);
  const previousScrollSizeRef = useRef("");
  const openedThreadRef = useRef("");
  const [returnButtonThread, setReturnButtonThread] = useState("");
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
  const { showExecution, waitingForReply } = executionHandoff(session?.threadId || "", messages, executionStatus);
  const transcript = projectTranscript({
    threadId: session?.threadId || "",
    messages,
    turnId: executionMatchesSession ? executionStatus.turnId || "" : "",
    active: showExecution && executionStatus.active && !completedExecution,
    retainPlaceholder: waitingForReply || (showExecution && (Boolean(executionStatus.notices?.length) || (completedExecution && executionStatus.phase !== "completed"))),
    showExecution,
  });
  const executionOn = (message: SessionMessage) => showExecution && message.id === transcript.executionMessageId;
  const executionAnchor = executionMatchesSession && executionStatus.turnId ? messages.filter(message => (
    message.role === "assistant" && message.phase === "commentary"
    && (message.protocolTurnId || message.turnId) === executionStatus.turnId
  )).at(-1) : undefined;
  const queueRows = queuedMessages.filter(({ message }) => !messages.some(current => current.submissionId === message.submissionId))
    .map(({ message, content, waiting }) => ({ id: `message:${messageListKey(message)}`, message, content, waiting, streaming: false, execution: false }));
  const visibleItems = ([
    ...transcript.persisted.map((message) => ({
      id: `message:${messageListKey(message)}`,
      message,
      streaming: false,
      execution: executionOn(message),
    })),
    ...(transcript.placeholder ? [{
      id: "message:execution-placeholder",
      message: { ...transcript.placeholder, authorName: assistantName,
        createdAt: executionAnchor?.createdAt || (executionMatchesSession ? executionStatus.startedAt || undefined : undefined) },
      streaming: false,
      execution: true,
      executionPlaceholder: true,
      local: true,
    }] : []),
    ...queueRows.filter(row => !row.waiting),
  ] as ConversationItem[]).sort((a, b) => compareMessageTime(a.message, b.message)).concat(queueRows.filter(row => row.waiting));
  const goalMessageId = completedGoalMessageId(visibleItems.map(item => {
    const message = item.message;
    return message.turnId === executionStatus.turnId && executionStatus.phase === "completed"
      ? { ...message, turnStatus: "completed", turnStartedAtMs: message.turnStartedAtMs ?? Date.parse(executionStatus.startedAt || "") }
      : message;
  }), completedGoal);
  useImperativeHandle(ref, () => ({
    composeForward: (source, selected) => composeForwardedMessages(source, visibleItems.filter(item => !item.executionPlaceholder), selected),
  }));
  // 用户授权：打开定位底部，仅在底部时跟随内容更新，不补偿历史阅读位置；后续修改须获用户明确同意。
  useLayoutEffect(() => {
    if (!active) {
      openedThreadRef.current = "";
      return;
    }
    const threadId = session?.threadId;
    const root = scrollRef.current;
    if (!threadId || loading || !root || openedThreadRef.current === threadId) return;
    followBottomRef.current = true;
    root.scrollTop = root.scrollHeight;
    openedThreadRef.current = threadId;
    setReturnButtonThread("");
  }, [active, loading, session?.threadId]);

  useLayoutEffect(() => {
    const root = scrollRef.current;
    const content = root?.firstElementChild;
    if (!active || !root || !content) return;
    const observer = new ResizeObserver(() => {
      if (followBottomRef.current) root.scrollTop = root.scrollHeight;
    });
    observer.observe(content);
    observer.observe(root);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    const root = scrollRef.current;
    if (!root) return;
    let disposed = false;
    const onScroll = () => {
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
    <div className={styles.viewport}>
      <div className={styles.scrollArea} {...edgeBounce} ref={scrollRef} onScroll={(event) => {
        const root = event.currentTarget;
        const size = `${root.scrollHeight}:${root.clientHeight}`;
        if (root.scrollHeight - root.scrollTop - root.clientHeight <= 2) followBottomRef.current = true;
        else if (size === previousScrollSizeRef.current && root.scrollTop < previousScrollTopRef.current) followBottomRef.current = false;
        previousScrollTopRef.current = root.scrollTop;
        previousScrollSizeRef.current = size;
        setReturnButtonThread(!followBottomRef.current ? session?.threadId || "" : "");
      }}>
        <section className={styles.conversation} aria-label="真实项目对话" aria-live="off">
        {!loading && !error && !session && listAvailable ? <div className={styles.state}>当前项目暂无可显示对话</div> : null}
        {session ? (
          <>
            {visibleItems.map((item) => (
              <Fragment key={item.id}>
                <div data-message-id={item.message.id}>
                  {selectedMessages && !item.executionPlaceholder && forwardableMessage(item.message).text.trim() ? <label className={styles.selectMessage}><input type="checkbox" aria-label={`选择消息 ${item.message.id}`} checked={selectedMessages.has(item.id)} onChange={() => onSelectMessage?.(item.id)} />选择</label> : null}
                  {item.content ?? <Message
                        message={item.message}
                        assistantId={assistantId}
                        failureReported={showExecution && Boolean(executionStatus.turnId)
                          && executionStatus.turnId === (item.message.protocolTurnId || item.message.turnId)
                          && (executionStatus.phase === "failed" || executionStatus.phase === "systemError")
                          && Boolean(executionStatus.detail || executionStatus.notices?.length)}
                        onSelect={!selectedMessages && !item.executionPlaceholder && forwardableMessage(item.message).text.trim() ? () => onSelectMessage?.(item.id) : undefined}
                        onQuote={!session.archived && onQuoteMessage ? () => onQuoteMessage(item.message) : undefined}
                        completedGoal={item.message.id === goalMessageId ? completedGoal : null}
                        streaming={item.streaming}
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
                        executionStatus={item.execution ? executionStatus : undefined}
                        contextStatus={item.execution ? contextStatus : undefined}
                        executionPlaceholder={item.executionPlaceholder}
                      />}
                </div>
                {item.message.modelSwitch ? <ModelSwitchNotice message={item.message} /> : null}
              </Fragment>
            ))}
            <OccupationNotice scope={session.threadId} messages={messages} />
            {queue}
          </>
        ) : null}
        {completedGoal && !executionStatus.active && !goalMessageId && !visibleItems.some(item => item.message.turnId) ? <div className={styles.actionRow}><span className={styles.goalAchieved} aria-label="目标达成结果"><Target aria-hidden="true" />已在 {Math.floor(completedGoal.timeUsedSeconds)} 秒内达成目标</span></div> : null}
        </section>
      </div>
      {loadingOlder ? <div className={styles.older} role="status" aria-label="正在加载更早消息"><LoaderCircle aria-hidden="true" /></div> : null}
      <JumpToLatest label={unreadThread === session?.threadId ? "有新消息" : "回到底部"} visible={Boolean(session?.threadId && returnButtonThread === session.threadId)} className={styles.jumpToLatest} onClick={() => {
        const root = scrollRef.current;
        followBottomRef.current = true;
        if (root) root.scrollTop = root.scrollHeight;
        setReturnButtonThread("");
      }} />
    </div>
  );
}
