import { usePageMotion, usePresence } from '../../../shared/hooks/useMotion';
import { UserInputDialog } from './UserInputDialog';
import { UsageSummaryControl } from '../../usage-monitor/components/UsageSummaryControl';
import { isOptimisticId } from '../../../../../windows/server/conversations/message-identity.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProviderSwitchDialog } from './ProviderSwitchDialog';
import { Files } from 'lucide-react';
import { FollowUpQueue } from './FollowUpQueue';
import { ConversationView, type ConversationViewHandle } from './ConversationView';
import {
  ConversationComposer,
  type ConversationComposerHandle,
} from './ConversationComposer';
import { ForwardMessageDialog } from './ForwardMessageDialog';
import { WorkspaceActions, RenameBar, useMessageSelection } from './WorkspaceActions';
import { ContentRenderer } from '../rendering/ContentRenderer';
import { ChatHeader } from './ChatHeader';
import { ConversationOrigin } from '../../project-directory/components/ConversationOrigin';
import { Avatar } from '../../../components/Avatar';
import { useWarmPanelCache } from '../../status-panel/panelCache';
import { ConversationDetails } from './ConversationDetails';
import { compactTime, conversationStatus } from '../../project-directory/model/presentation';
import { isInternalTaskResult, isVisibleTaskMessage, withMessageAuthor } from '../../../../../windows/server/conversations/content-preview.mjs';
import type { ChatTab, Conversation, ConversationState, UsageState } from '../../project-directory/model/workspaceTypes';
import { conversationApi } from '../data/conversationApi';
import { mergeMessageList } from '../state/conversationMerge';
import { deliveryPatch, queuedTranscriptMessage } from '../state/optimisticMessage';

type Props = {
  visible: boolean;
  c: ConversationState;
  usage: UsageState;
  initialReady: boolean;
  tab: ChatTab;
  setTab: (tab: ChatTab) => void;
  details: boolean;
  setDetails: (open: boolean) => void;
  agentId: string;
  conversationId?: string;
  selectedName: string;
  selected?: Conversation;
  onBack: () => void;
  onShare: () => void;
  targets: Conversation[];
  onOpenTarget: (item: Conversation) => Promise<boolean>;
};

export function ChatWorkspace({
  visible,
  c,
  usage,
  initialReady,
  tab,
  setTab,
  details,
  setDetails,
  agentId,
  conversationId,
  selectedName,
  selected,
  onBack,
  onShare,
  targets,
  onOpenTarget,
}: Props) {
  useWarmPanelCache(c.selectedId, agentId ? conversationId : undefined);
  const composers = useRef(new Map<string, { threadId: string; state: ConversationState }>());
  const composerRefs = useRef(new Map<string, ConversationComposerHandle>());
  const drawer = usePresence(details);
  const chatMotion = usePageMotion<HTMLDivElement>(tab + ':' + c.selectedId, true);
  const toggleDetails = () => setDetails(!details);
  const viewRef = useRef<ConversationViewHandle>(null);
  const {
    selectedIds,
    toggleSelection,
    selectionBar,
    clearSelection,
    forwardDialog,
    setForwardDialog,
    forwardBusy,
    setForwardBusy,
    forwardError,
    setForwardError,
  } = useMessageSelection(c.selectedId);
  const [pendingForward, setPendingForward] = useState<{ threadId: string; text: string } | null>(null);
  const currentThread = useRef(c.selectedId);
  currentThread.current = c.selectedId;

  const composerKeyFor = (threadId: string) => [...composers.current.entries()].find(([, entry]) => entry.threadId === threadId)?.[0];
  const composerKey = composerKeyFor(c.selectedId) || c.composerKey || c.selectedId;
  if (c.selectedId && c.session?.threadId === c.selectedId && !c.session.readOnly)
    composers.current.set(composerKey, { threadId: c.selectedId, state: c });
  const activeComposer = () => composerRefs.current.get(composerKey);
  useEffect(() => {
    if (!pendingForward || pendingForward.threadId !== c.selectedId || c.loadingSession) return;
    if (c.sessionError && c.session?.threadId !== c.selectedId) {
      setForwardError('无法读取目标对话，未填入转发内容');
      setPendingForward(null);
      return;
    }
    if (c.session?.threadId !== c.selectedId) return;
    if (c.session.archived || c.session.readOnly || !c.connected) {
      setForwardError('目标对话不可发送，未填入转发内容');
      setPendingForward(null);
      return;
    }
    const composer = activeComposer();
    if (c.executionStatus.threadId !== c.selectedId) return;
    if (c.executionStatus.phase === 'recovering' || c.executionStatus.phase === 'unknown') {
      setForwardError('目标对话暂不可发送，未填入转发内容');
      setPendingForward(null);
      return;
    }
    if (!composer) return;
    if (!composer.insertForward(pendingForward.text)) setForwardError('请先处理输入框中的草稿，再转发消息');
    else clearSelection();
    setPendingForward(null);
  }, [
    pendingForward,
    c.selectedId,
    c.session,
    c.sessionError,
    c.loadingSession,
    c.connected,
    c.executionStatus.threadId,
    c.executionStatus.phase,
  ]);
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const projectRoot = c.session?.cwd || selected?.session?.cwd || c.project?.root;
  const { displaySession, waitingItems, queueRowIds } = useMemo(() => {
    const queueRowIds = c.store.queueRowIds(c.selectedId);
    const persisted = new Set(c.session?.messages.filter(message => !isOptimisticId(message.id)).map(message => message.submissionId));
    const waitingItems = c.queueItems.filter(item => item.state !== 'dispatching' && !isInternalTaskResult(item.text)
      && !persisted.has(item.submissionId) && !(item.dispatchSubmissionId && persisted.has(item.dispatchSubmissionId)));
    if (!c.session) return { displaySession: null, waitingItems, queueRowIds };
    const queuedIds = new Set(waitingItems.flatMap(item => [item.submissionId, item.dispatchSubmissionId]));
    const messages = c.session.messages.filter(message => {
      if (!isVisibleTaskMessage(message)) return false;
      return !message.submissionId || !isOptimisticId(message.id) || !queuedIds.has(message.submissionId);
    });
    const dispatching = c.queueItems
      .filter(item => item.state === 'dispatching' && !isInternalTaskResult(item.text))
      .map(item => ({
        ...queuedTranscriptMessage(item, item.dispatchSubmissionId || item.submissionId),
        deliveryState: 'sending' as const,
      }));
    return { waitingItems, queueRowIds, displaySession: {
      ...c.session,
      messages: mergeMessageList(dispatching, messages).map(message => withMessageAuthor(message, selectedName, agentId)),
    } };
  }, [c.session, c.queueItems, selectedName, agentId, c.store, c.selectedId]);
  const files = useMemo(
    () =>
      c.session?.messages.flatMap(message => {
        const blocks = message.blocks?.filter(block => block.type !== 'markdown' && block.type !== 'options');
        return blocks?.length ? [{ ...message, blocks }] : [];
      }) || [],
    [c.session?.messages]
  );
  const forward = async (target: Conversation) => {
    const sourceId = c.selectedId;
    const composed = viewRef.current?.composeForward(
      `${selected?.subtitle || '对话'} / ${selected?.name || c.session?.title || selectedName} (${sourceId})`,
      selectedIds || new Set()
    );
    if (!target?.threadId || !composed?.text || !c.connected) return;
    setForwardBusy(true);
    setForwardError('');
    try {
      const session = await conversationApi.session(target.threadId, {}, undefined, target.conversationId || '');
      if (currentThread.current !== sourceId) throw new Error('来源对话已变化，请重新选择消息');
      if (!('messages' in session) || session.threadId !== target.threadId || session.archived || session.readOnly || target.pending)
        throw new Error('目标对话不可发送或已归档');
      const existing = composerKeyFor(target.threadId);
      if (existing && composerRefs.current.get(existing)?.hasDraft()) throw new Error('请先处理输入框中的草稿，再转发消息');
      setPendingForward({ threadId: target.threadId, text: composed.text });
      if (!(await onOpenTarget(target))) {
        setPendingForward(null);
        throw new Error('无法打开目标对话，未填入转发内容');
      }
      setForwardDialog(false);
    } catch (error) {
      setForwardError(error instanceof Error ? error.message : '无法打开目标对话');
    } finally {
      setForwardBusy(false);
    }
  };
  const queueActions = {
    busy: c.queueBusy,
    onRemove: c.removeQueueItem,
    onMove: c.moveQueueItem,
    onRetry: c.retryQueueItem,
    onSendNow: c.sendQueueItem,
  };
  const chatAvatar = (
    <Avatar
      name={selectedName}
      projectRoot={projectRoot}
      agentId={agentId}
      active={c.executionStatus.active && c.executionStatus.phase !== 'submitted'}
      size="small"
    />
  );
  return (
    <section className="chat-workspace" aria-label="聊天工作区">
      <ChatHeader
        avatar={
          <button type="button" className="sp-avatar-button" aria-label="查看助手状态"
            aria-expanded={details} onClick={toggleDetails}>{chatAvatar}</button>
        }
        controls={{
          name: agentId ? selectedName : selected?.name || c.session?.title || selectedName,
          origin: <ConversationOrigin origin={selected?.origin || c.session?.createdBy}
            creatorName={selected?.creatorName || c.session?.creatorName}
            nativeSubagent={selected?.nativeSubagent || c.session?.nativeSubagent} />,
          status: conversationStatus(c.executionStatus, c.contextStatus.phase) || selected?.label,
          details, toggleDetails,
          running: c.executionStatus.active && c.executionStatus.threadId === c.selectedId,
        }}
        subtitle={
          projectRoot?.split(/[\\/]/).filter(Boolean).at(-1) ||
          (!initialReady && c.selectedId ? '正在恢复对话…' : '未关联')
        }
        onBack={onBack}
        tab={tab}
        onTabChange={setTab}
        fileCount={files.length}
      />
      {renameDraft !== null && (
        <RenameBar
          label="对话"
          draft={renameDraft}
          setDraft={setRenameDraft}
          busy={c.renaming}
          onSave={async name => {
            if (await c.renameSession(name)) setRenameDraft(null);
          }}
        />
      )}
      <div className="chat-content-row">
        <div className="chat-primary">
          <div ref={chatMotion} className="chat-messages" style={{ display: tab === 'messages' ? undefined : 'none' }}>
            <ConversationView
              ref={viewRef}
              selectedMessages={selectedIds}
              onSelectMessage={toggleSelection}
              queue={
                c.queueError ? <FollowUpQueue items={[]} {...queueActions} error={c.queueError} onEdit={async () => false} /> : null
              }
              queueRowIds={queueRowIds}
              queuedMessages={waitingItems
                .map(item => ({
                  message: { ...queuedTranscriptMessage(item), authorName: item.authorName || "我",
                    ...deliveryPatch(item.state === "failed" ? "failed" : undefined, item.error) },
                  waiting: item.state === 'pending',
                  content: (
                    <FollowUpQueue
                      compacting={c.contextStatus.threadId === item.threadId && c.contextStatus.phase === 'compacting'}
                      items={c.queueItems}
                      onlyId={item.id}
                      {...queueActions}
                      error=""
                      onEdit={queued => activeComposer()?.editQueuedMessage(queued, c.removeQueueItem) ?? Promise.resolve(false)}
                    />
                  ),
                }))}
              session={displaySession}
              key={c.composerKey || 'conversation'}
              active={visible && tab === 'messages'}
              assistantName={selectedName}
              assistantId={agentId}
              completedGoal={c.goal?.status === 'complete' ? c.goal : null}
              loading={c.loadingSession || Boolean(c.selectedId && !displaySession && !initialReady)}
              contentSyncState={c.contentSyncState}
              loadingOlder={c.loadingOlder}
              error={c.sessionError}
              preparationError={c.sendPreparationError}
              listAvailable={initialReady && !c.listError}
              executionStatus={c.executionStatus}
              contextStatus={c.contextStatus}
              onLoadOlder={c.loadOlder}
              onForkMessage={c.forkFromMessage}
              forkingMessageId={c.forkingMessageId}
              onEditMessage={c.beginEditMessage}
              onQuoteMessage={c.session?.readOnly ? undefined : message => activeComposer()?.quoteMessage(message)}
              editingMessageId={c.editingMessageId}
              onRetryMessage={c.retryPendingMessage}
              retryingMessageId={c.retryingMessageId}
            />
          </div>
          {tab === 'files' && (
            <div className="content-panel">
              <div className="panel-title">
                <Files size={22} />
                <h2>对话文件</h2>
              </div>
              {files.length ? (
                files.map(m => (
                  <div className="file-row" key={m.id}>
                    <small>{compactTime(m.createdAt)}</small>
                    <ContentRenderer threadId={c.selectedId} message={m} />
                  </div>
                ))
              ) : (
                <div className="files-empty">
                  <Files size={40} />
                  <strong>此对话暂无附件</strong>
                  <span>聊天中发送或生成的文件会显示在这里</span>
                </div>
              )}
            </div>
          )}
          <div className="chat-composer" style={{ display: tab === 'messages' ? undefined : 'none' }}>
            {visible && !c.session?.readOnly && c.userInputRequest && !c.userInputRequest.required
              && c.userInputRequest.threadId === c.selectedId && (
              <UserInputDialog key={JSON.stringify([c.selectedId,c.userInputRequest.turnId,c.userInputRequest.requestId])}
                request={c.userInputRequest} onSubmit={c.answerUserInput} />
            )}
            {selectionBar}
            {forwardError && !forwardDialog ? <p role="alert">{forwardError}</p> : null}
            {[...composers.current.entries()].map(([key, { state }]) => (
              <div key={key} style={{ display: key === composerKey && !c.session?.readOnly ? undefined : 'none' }}>
                <ConversationComposer
                  usageControl={
                    <UsageSummaryControl
                      currentModel={state.visibleModel}
                      snapshot={usage.snapshot}
                      loading={usage.loading}
                      error={usage.error}
                      onRefresh={() => void usage.refresh(true)}
                    />
                  }
                  ref={instance => {
                    if (instance) composerRefs.current.set(key, instance);
                    else composerRefs.current.delete(key);
                  }}
                  connected={state.connected}
                  selected={Boolean(state.selectedId)}
                  archived={Boolean(state.session?.archived)}
                  status={state.executionStatus}
                  inserting={state.executionStatus.active && state.sending && state.session?.conversationKind === 'direct'}
                  contextStatus={state.contextStatus}
                  shownModel={state.visibleModel}
                  shownEffort={state.visibleEffort}
                  models={state.models}
                  modelsLoading={state.modelsLoading}
                  modelChanging={state.modelChanging}
                  modelError={state.modelError}
                  onPrepareSend={state.prepareSend}
                  onSend={state.sendMessage}
                  onQueue={state.queueMessage}
                  queueProviderSwitch={state.queueProviderSwitch}
                  queueing={state.queueBusy}
                  editingMessage={state.editingMessage}
                  onCancelEdit={state.cancelEditMessage}
                  onInterrupt={state.interrupt}
                  onReview={state.review}
                  goal={state.goal}
                  goalBusy={state.goalBusy}
                  goalError={state.goalError}
                  onChangeGoalStatus={state.changeGoalStatus}
                  onClearGoal={state.clearGoal}
                  onSetGoal={state.setGoal}
                  onEditGoal={state.editGoal}
                  onCompactContext={state.compactContext}
                  onAutoCompactThresholdChange={state.setAutoCompactThreshold}
                  onModelChange={state.changeModel}
                  onReasoningEffortChange={state.changeReasoningEffort}
                />
              </div>
            ))}
          </div>
        </div>
        {drawer.shown && (
          <ConversationDetails exitProps={drawer.exitProps}
            actions={
              <WorkspaceActions
                label="对话"
                details={details}
                onShare={() => { setDetails(false); onShare(); }}
                shareDisabled={!c.session}
                renameDisabled={!c.session}
                onRename={() => { setDetails(false); setRenameDraft(c.session?.title || ''); }}
                onToggleDetails={toggleDetails}
              />
            }
            c={c}
            agentId={agentId}
            conversationId={conversationId}
            selectedName={selectedName}
            onClose={() => setDetails(false)}
          />
        )}
      </div>
      <ForwardMessageDialog
        open={forwardDialog}
        targets={targets}
        sourceId={c.selectedId}
        busy={forwardBusy}
        error={forwardError}
        onClose={() => setForwardDialog(false)}
        onForward={target => void forward(target)}
      />
      <ProviderSwitchDialog c={c} />
    </section>
  );
}
