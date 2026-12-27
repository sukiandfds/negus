import { ComposerFrame } from '../../conversations/components/ComposerFrame';
import { useCommandMenu } from "../../conversations/components/useCommandMenu";
import { useEffect, useRef, useState } from "react";
import { useAttachmentDraft } from "../../attachments/hooks/useAttachmentDraft";
import type { MediaFile } from "../../../shared/model/media";
import styles from "./GroupComposer.module.css";

export interface GroupComposerCopy {
  placeholder: string;
  stopLabel: string;
  stopDetail: string;
}

export const defaultGroupComposerCopy: GroupComposerCopy = {
  placeholder: "发送消息给运营管理；也可以 @ 指定员工",
  stopLabel: "停止当前任务",
  stopDetail: "终止当前群聊正在运行和排队的任务",
};

export function GroupComposer({ disabled, busy = false, error, notice = "", quote = null, editingMessage = null, copy: copyOverrides, onClearQuote, onSend, onEdit, onCancelEdit, onInterrupt }: {
  disabled: boolean;
  busy?: boolean;
  error: string;
  notice?: string;
  quote?: { id: string; authorName: string; text: string } | null;
  editingMessage?: { id: string; text: string } | null;
  copy?: Partial<GroupComposerCopy>;
  onClearQuote?: () => void;
  onSend: (text: string, attachments?: MediaFile[], replyTo?: { id: string; authorName: string; text: string } | null, finishUpload?: (id: string) => Promise<MediaFile[]>) => Promise<boolean>;
  onEdit?: (messageId: string, text: string) => Promise<boolean>;
  onCancelEdit?: () => void;
  onInterrupt: () => Promise<boolean>;
}) {
  const copy = { ...defaultGroupComposerCopy, ...copyOverrides };
  const [text, setText] = useState("");
  const draft = useAttachmentDraft();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);
  const commands = useCommandMenu({ text, setText, textareaRef, onInterrupt, disabled, group: copy });

  const submit = async () => {
    if (submittingRef.current || disabled || draft.uploading || (!text.trim() && !draft.attachments.length)) return;
    submittingRef.current = true;
    const transfer = !editingMessage && draft.attachments.length ? draft.prepareMessageAttachments() : null;
    try {
      const accepted = editingMessage && onEdit
        ? await onEdit(editingMessage.id, text)
        : await onSend(text, transfer?.previews || [], quote, transfer?.finishUpload);
      if (accepted) setText("");
    } finally {
      transfer?.dispose();
      submittingRef.current = false;
    }

  };

  useEffect(() => {
    if (!editingMessage) return;
    setText(editingMessage.text);
    commands.close();
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(editingMessage.text.length, editingMessage.text.length);
    });
  }, [editingMessage?.id]);

  const stopping = busy && !text.trim() && !draft.attachments.length;
  const sendLabel = editingMessage ? "重新发送" : busy ? "加入等候" : "发送";
  const sendDisabled = disabled || (!text.trim() && (Boolean(editingMessage) || !draft.attachments.length));
  return (
    <ComposerFrame label="群聊输入" prompt="发送群聊消息" draft={draft} commands={commands}
      blocked={Boolean(text || draft.attachments.length || quote || editingMessage || disabled || busy || draft.uploading)}
      notices={error ? <div className={styles.errorText} role="alert">{error}</div>
        : notice ? <div className={styles.noticeText} role="status">{notice}</div> : null}
      edit={editingMessage && {
        preview: editingMessage.text || "附件指令",
        onCancel: () => { setText(""); draft.clear(); onCancelEdit?.(); },
      }}
      disableDrop={Boolean(editingMessage)} disableAttachments={disabled || draft.uploading || Boolean(editingMessage)}
      cancelUpload={draft.cancelUpload}
      reply={{ quote: editingMessage ? null : quote, onClear: onClearQuote }}
      input={{
        ref: textareaRef, value: text, disabled, submit, placeholder: editingMessage ? "修改群消息" : copy.placeholder,
        onChange: event => setText(event.target.value), onFiles: editingMessage ? undefined : draft.addFiles,
      }}
      action={{
        label: draft.uploading ? "取消上传" : stopping ? copy.stopLabel : sendLabel,
        stop: draft.uploading || stopping, disabled: !draft.uploading && !stopping && sendDisabled,
        action: draft.uploading ? draft.cancelUpload : stopping ? onInterrupt : submit,
      }}
    />
  );
}
