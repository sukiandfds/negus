import { useCommandMenu } from "./useCommandMenu";
import { contentPreview } from "../../../../../windows/server/conversations/content-preview.mjs";
import { MessageAction, MessageInput } from "./MessageInput";
import { useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { ListEnd } from "lucide-react";
import { AttachmentButton, AttachmentPreviews } from "../../attachments/components/AttachmentDraft";
import { useAttachmentDraft } from "../../attachments/hooks/useAttachmentDraft";
import { ContextControl } from "../../context-management/components/ContextControl";
import type { ContextStatus } from "../../context-management/model/types";
import type { ExecutionStatus as ExecutionStatusValue } from "../../execution/model/types";
import { ModelSettingsControl } from "../../models/components/ModelSettingsControl";
import type { CodexModel } from "../../models/model/types";
import type { MediaFile } from "../../../shared/model/media";
import type { FollowUpQueueItem } from "../model/followUpQueue";
import type { SessionMessage } from "../model/types";
import { heartbeatAssistantText, parseHeartbeatUser } from "../rendering/heartbeatMessage";
import { GoalConfirmation } from "../../goals/components/GoalConfirmation";
import { GoalControl } from "../../goals/components/GoalControl";
import { goalElapsedSeconds, type EditableGoalStatus, type ThreadGoal } from "../../goals/model/types";
import { QuoteDraft, type MessageQuote } from "./QuoteDraft";
import { MessageEditingBar } from "./MessageEditingBar";
import styles from "./ConversationComposer.module.css";

const visibleMessageText = (message: SessionMessage) => parseHeartbeatUser(message.text)?.instructions ?? heartbeatAssistantText(message.text) ?? message.text;

export interface ConversationComposerHandle {
  quoteMessage: (message: SessionMessage) => void;
  editQueuedMessage: (item: FollowUpQueueItem, remove: (id: string) => Promise<boolean>) => Promise<boolean>;
  hasDraft: () => boolean;
  insertForward: (text: string) => boolean;
}

interface ConversationComposerProps {
  ref?: Ref<ConversationComposerHandle>;
  usageControl?: ReactNode;
  desktopContext?: ReactNode;
  connected: boolean;
  selected: boolean;
  archived: boolean;
  status: ExecutionStatusValue;
  inserting?: boolean;
  contextStatus: ContextStatus;
  shownModel: string;
  shownEffort: string;
  models: CodexModel[];
  modelsLoading: boolean;
  modelChanging: boolean;
  modelError: string;
  onPrepareSend?: (queue: boolean) => Promise<string | false>;
  onSend: (text: string, attachments?: MediaFile[], preparedThread?: string, finishUpload?: (submissionId: string) => Promise<MediaFile[]>) => Promise<boolean>;
  onQueue: (text: string, attachments?: MediaFile[], finishUpload?: (id: string) => Promise<MediaFile[]>, preparedThread?: string) => Promise<boolean>;
  queueing: boolean;
  queueProviderSwitch?: boolean;
  editingMessage: SessionMessage | null;
  onCancelEdit: () => void;
  onInterrupt: () => Promise<boolean>;
  onReview: () => Promise<boolean>;
  goal: ThreadGoal | null;
  goalBusy: boolean;
  goalError: string;
  onChangeGoalStatus: (status: EditableGoalStatus, queue?: boolean) => Promise<boolean>;
  onClearGoal: () => Promise<boolean>;
  onSetGoal: (objective: string, attachments?: MediaFile[], queue?: boolean) => Promise<boolean>;
  onEditGoal: (objective: string) => Promise<boolean>;
  onCompactContext: () => Promise<boolean>;
  onAutoCompactThresholdChange: (threshold: number | null) => Promise<boolean>;
  onModelChange: (model: string, reasoningEffort?: string) => Promise<boolean>;
  onReasoningEffortChange: (reasoningEffort: string) => Promise<boolean>;
}

export function ConversationComposer({
  ref,
  desktopContext, usageControl,
  connected, selected, archived, status, contextStatus,
  shownModel, shownEffort,
  models, modelsLoading, modelChanging, modelError,
  inserting, onSend, onPrepareSend, onQueue, queueing, queueProviderSwitch,
  editingMessage, onCancelEdit,
  onInterrupt, onReview, goal: nativeGoal, goalBusy, goalError, onChangeGoalStatus, onClearGoal, onSetGoal, onEditGoal,
  onCompactContext, onAutoCompactThresholdChange, onModelChange,
  onReasoningEffortChange,
}: ConversationComposerProps) {
  // A restart can end the turn before Codex updates its persisted goal.
  // Freeze only the stale view; a newer goal or turn takes precedence.
  const interruptedAt = !status.active && status.phase === "interrupted" && status.interruptionReason === "serviceRestart"
    ? Date.parse(status.updatedAt || "") : NaN;
  const goal: ThreadGoal | null = nativeGoal?.status === "active" && nativeGoal.updatedAt * 1000 <= interruptedAt
    ? { ...nativeGoal, status: "blocked", timeUsedSeconds: goalElapsedSeconds(nativeGoal, interruptedAt) }
    : nativeGoal;
  const [text, setText] = useState("");
  const [queueNext, setQueueNext] = useState(false);
  const [quote, setQuote] = useState<MessageQuote | null>(null);
  const [goalConfirmation, setGoalConfirmation] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const promptId = useId();
  const submittingRef = useRef(false);
  const draft = useAttachmentDraft();
  const [sendingDraft, setSendingDraft] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const inputDisabled = sendingDraft || withdrawing || !selected || archived || queueing || draft.uploading || goalBusy;
  const editing = Boolean(editingMessage);
  const sendToQueue = (queueNext || queueProviderSwitch || contextStatus.phase === "compacting") && !editing;
  const sendLabel = editing ? "重新发送" : sendToQueue ? "加入等候队列" : status.active ? "插入发送" : "发送";
  const inheritedAttachments = editingMessage?.blocks?.flatMap((block) => (
    "file" in block && block.file ? [block.file] : []
  )) || [];
  const hasContent = Boolean(text.trim() || draft.attachments.length || inheritedAttachments.length);
  const skillProvider = shownModel.includes('::') ? shownModel.split('::')[0] : models.find(m => m.model === shownModel)?.modelProviderId;
  const commands = useCommandMenu({ text, setText, textareaRef, onInterrupt, disabled: inputDisabled, provider: skillProvider });
  useImperativeHandle(ref, () => ({
    hasDraft: () => Boolean(editing || hasContent || quote || submittingRef.current || draft.uploading),
    insertForward: value => {
      if (inputDisabled || editing || hasContent || quote || submittingRef.current || !value.trim()) {
        draft.setError("请先处理输入框中的草稿，再转发消息");
        return false;
      }
      setText(value);
      requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
      return true;
    },
    quoteMessage: message => {
      if (!selected || archived) return;
      onCancelEdit();
      const visible = visibleMessageText(message);
      setQuote({ id: message.id, preview: contentPreview(visible === message.text ? message : { text: visible }), authorName: message.authorName || (message.role === "user" ? "我" : "助手"),
        text: visible || message.blocks?.map(block => "file" in block && block.file ? block.file.name : `[${block.type}]`).join(" ") || "附件" });
      requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    },
    editQueuedMessage: async (item, remove) => {
      if (inputDisabled || submittingRef.current) return false;
      if (editing || hasContent) {
        draft.setError("请先处理输入框中的草稿，再编辑等待消息");
        textareaRef.current?.focus();
        return false;
      }
      submittingRef.current = true;
      setWithdrawing(true);
      setText(item.text);
      setQuote(null);
      draft.restoreFiles(item.attachments);
      commands.close();
      try {
        if (!await remove(item.id)) {
          setText("");
          draft.clear();
          draft.setError("撤回未确认，已退出编辑，请查看原消息状态后重试。");
          return false;
        }
        requestAnimationFrame(() => textareaRef.current?.focus());
        return true;
      } finally {
        submittingRef.current = false;
        setWithdrawing(false);
      }
    },
  }));
  useEffect(() => {
    if (!editingMessage) return;
    setText(visibleMessageText(editingMessage));
    setQuote(null);
    commands.close();
    draft.clear();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [draft.clear, editingMessage?.id]);

  const submit = async (confirmedGoal = false) => {
    const disabled = inputDisabled || inserting || !hasContent;
    if (disabled || submittingRef.current) return;
    const goalMatch = !editing && !quote ? text.trim().match(/^\/goal(?:\s+([\s\S]*))?$/iu) : null;
    if (goalMatch && (goalMatch[1]?.trim() || draft.attachments.length) && !confirmedGoal && goal && goal.status !== "complete") {
      setGoalConfirmation(true);
      return;
    }
    if (goalMatch && !goalMatch[1]?.trim() && !draft.attachments.length && !goal) return;
    submittingRef.current = true;
    const submittedText = text;
    const submittedQuote = quote;
    let uploaded: MediaFile[] = [];
    const restoreDraft = () => {
      if (uploaded.length) draft.restoreFiles(uploaded);
      setText(current => current || submittedText);
      setQuote(current => current || submittedQuote);
    };
    const messageText = quote ? `${[`引用 ${quote.authorName}：`, quote.text].join("\n").split(/\r?\n/u).map(line => `> ${line}`).join("\n")}\n\n${submittedText}` : submittedText;
    if (!editing && !quote && !draft.attachments.length && !inheritedAttachments.length) {
      const command = submittedText.trim().toLocaleLowerCase();
      if (command === "/compact" || command === "/stop" || command === "/review") {
        setText("");
        commands.close();
        try {
          const accepted = command === "/compact"
            ? await onCompactContext()
            : command === "/stop" ? await onInterrupt() : await onReview();
          if (!accepted) setText(submittedText);
        } catch {
          setText(submittedText);
        } finally {
          submittingRef.current = false;
        }
        return;
      }
    }
    try {
      const preparedThread = !goalMatch && onPrepareSend ? await onPrepareSend(sendToQueue) : undefined;
      if (preparedThread === false) return;
      const send = async (files: MediaFile[], finish?: (id: string) => Promise<MediaFile[]>) => {
        const accepted = sendToQueue ? await onQueue(messageText, files, finish, preparedThread || undefined)
          : await onSend(messageText, files, preparedThread || undefined, finish);
        if (accepted && sendToQueue) setQueueNext(false);
        return accepted;
      };
      setText("");
      commands.close();
      if (!editing && !goalMatch && draft.attachments.length) {
        const transfer = draft.prepareMessageAttachments();
        setSendingDraft(true);
        setQuote(null);
        let accepted: boolean;
        try {
          const finish = async (id: string) => uploaded = await transfer.finishUpload(id);
          accepted = await send(transfer.previews, finish);
        } catch (error) {
          draft.setError(error instanceof Error ? error.message : "附件发送失败");
          accepted = false;
        } finally {
          transfer.dispose();
        }
        if (!accepted) restoreDraft();
        return;
      }
      uploaded = draft.attachments.length ? await draft.uploadAll() : [];
      const submittedAttachments = editing
        ? [...inheritedAttachments, ...uploaded.filter((attachment) => !inheritedAttachments.some((item) => item.id === attachment.id))]
        : uploaded;
      draft.clear();
      setQuote(current => current === submittedQuote ? null : current);
      const accepted = goalMatch
        ? (goalMatch[1]?.trim() || submittedAttachments.length
          ? await onSetGoal(goalMatch[1]?.trim() || "", submittedAttachments, sendToQueue)
          : await onChangeGoalStatus("active", sendToQueue))
        : await send(submittedAttachments);
      if (accepted && goalMatch) setQueueNext(false);
      if (!accepted) restoreDraft();
    } catch {
      restoreDraft();
    } finally {
      setSendingDraft(false);
      submittingRef.current = false;
    }
  };

  const stopping = ((status.active && status.phase !== "submitted") || goal?.status === "active") && !hasContent;
  const actionLabel = draft.uploading ? "取消图片上传" : stopping ? "停止当前任务" : sendLabel;
  const action = draft.uploading ? draft.cancelUpload : stopping ? onInterrupt : submit;

  return (
      <div className={styles.positioner} data-update-blocked={Boolean(text || draft.attachments.length || quote || editing || sendingDraft || draft.uploading || queueing || goalConfirmation) || undefined}>
        {desktopContext}
        <GoalControl goal={goal} busy={goalBusy} error={goalError}
          disabled={!connected || !selected || archived}
          onStatusChange={onChangeGoalStatus} onClear={onClearGoal} onEdit={onEditGoal} />
        {goalConfirmation ? <GoalConfirmation
          attachmentNames={draft.attachments.map(({ file }) => file.name)}
          objective={text.replace(/^\s*\/goal\s*/iu, "")}
          onCancel={() => setGoalConfirmation(false)}
          onConfirm={() => { setGoalConfirmation(false); void submit(true); }} /> : null}
      <div
        className={styles.composer}
        aria-label="Codex 对话输入"
        onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
        onDrop={(event) => {
          if (inputDisabled || !event.dataTransfer.files.length) return;
          event.preventDefault();
          draft.addFiles(event.dataTransfer.files);
        }}
      >
        {commands.menu}
        {editingMessage ? <MessageEditingBar preview={visibleMessageText(editingMessage) || "附件指令"} onCancel={() => {
          setText("");
          draft.clear();
          onCancelEdit();
        }} /> : null}
        <AttachmentPreviews
          includeOriginal={draft.includeOriginal}
          attachments={sendingDraft ? [] : draft.attachments}
          error={draft.error}
          uploading={draft.uploading}
          uploadSlow={draft.uploadSlow}
          onRemove={draft.removeFile}
        />
        <label className={styles.srOnly} htmlFor={promptId}>给 Codex 发送指令</label>
        <QuoteDraft quote={quote} onClear={() => setQuote(null)} />
        {contextStatus.phase === "completed" && contextStatus.message
          ? <div className={styles.editingBar} role="status">{contextStatus.message}</div> : null}
        {sendToQueue ? <div className={styles.editingBar} role="status">消息将进入等候队列</div> : null}
        <MessageInput
          id={promptId}
          ref={textareaRef}
          value={text}
          placeholder={!selected ? "请选择一个对话" : archived ? "已归档，请先恢复对话" : !sendToQueue && status.active && status.phase !== "submitted" ? "追加指令，引导当前任务" : "给 Codex 发送指令"}
          disabled={inputDisabled}
          onChange={(event) => {
            setText(event.target.value);
            commands.update(event.target.value, event.target.selectionStart);
          }}
          submit={submit} onFiles={draft.addFiles}
          onClick={(event) => commands.update(event.currentTarget.value, event.currentTarget.selectionStart)}
          onKeyDown={commands.onKeyDown}
        />
        <div className={styles.footer}>
          <div className={styles.leadingControls} onPointerDown={() => textareaRef.current?.blur()}>
            <AttachmentButton disabled={inputDisabled} onFiles={draft.addFiles} />
            {commands.button}
            <button
              className={styles.commandButton}
              type="button"
              aria-label="等候队列"
              title="等候队列"
              aria-pressed={sendToQueue}
              disabled={inputDisabled || editing}
              onClick={() => setQueueNext(current => !current)}
            >
              <ListEnd aria-hidden="true" />
            </button>
          </div>
          <span className={styles.spacer} />
          <div className={styles.settingsControls}>
            <ModelSettingsControl usageControl={usageControl}
              currentModel={shownModel}
              currentEffort={shownEffort}
              models={models}
              loading={modelsLoading}
              changing={modelChanging}
              error={modelError}
              disabled={!selected || archived}
              onModelChange={onModelChange}
              onReasoningEffortChange={onReasoningEffortChange}
            />
            <ContextControl
              status={contextStatus}
              disabled={!connected || !selected || archived}
              onCompact={onCompactContext}
              onThresholdChange={onAutoCompactThresholdChange}
            />
          </div>
          <MessageAction label={actionLabel} action={action} stop={draft.uploading || stopping}
            disabled={!draft.uploading && (inserting || inputDisabled || (!stopping && !hasContent))} />
        </div>
      </div>
    </div>
  );
}
