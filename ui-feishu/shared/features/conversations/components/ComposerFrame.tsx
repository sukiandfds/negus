import { useId, type ComponentProps, type ReactNode } from 'react';
import { AttachmentButton, AttachmentPreviews } from '../../attachments/components/AttachmentDraft';
import type { useAttachmentDraft } from '../../attachments/hooks/useAttachmentDraft';
import type { useCommandMenu } from './useCommandMenu';
import { MessageAction, MessageInput } from './MessageInput';
import { MessageEditingBar } from './MessageEditingBar';
import { QuoteDraft } from './QuoteDraft';
import styles from './ConversationComposer.module.css';

type Props = {
  label: string;
  prompt: string;
  blocked: boolean;
  draft: ReturnType<typeof useAttachmentDraft>;
  commands: ReturnType<typeof useCommandMenu>;
  edit?: ComponentProps<typeof MessageEditingBar> | null;
  reply: ComponentProps<typeof QuoteDraft>;
  input: ComponentProps<typeof MessageInput>;
  action: ComponentProps<typeof MessageAction>;
  disableAttachments: boolean;
  disableDrop: boolean;
  hidePreviews?: boolean;
  cancelUpload?: () => void;
  notices?: ReactNode;
  hints?: ReactNode;
  tools?: ReactNode;
  settings?: ReactNode;
};

export function ComposerFrame({ label, prompt, blocked, draft, commands, edit, reply, input, action,
  disableAttachments, disableDrop, hidePreviews, cancelUpload, notices, hints, tools, settings }: Props) {
  const id = useId();
  return <div className={styles.positioner} data-update-blocked={blocked || undefined}>
    {notices}
    <div className={styles.composer} aria-label={label}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDrop={event => {
        if (disableDrop || !event.dataTransfer.files.length) return;
        event.preventDefault();
        draft.addFiles(event.dataTransfer.files);
      }}>
      {commands.menu}
      {edit && <MessageEditingBar {...edit} />}
      <AttachmentPreviews includeOriginal={draft.includeOriginal} attachments={hidePreviews ? [] : draft.attachments}
        error={draft.error} uploading={draft.uploading} uploadSlow={draft.uploadSlow}
        onRemove={draft.removeFile} onCancelUpload={cancelUpload} />
      <label className={styles.srOnly} htmlFor={id}>{prompt}</label>
      <QuoteDraft {...reply} />
      {hints}
      <MessageInput {...input} id={id} />
      <div className={styles.footer}>
        <div className={styles.leadingControls} onPointerDown={() => input.ref.current?.blur()}>
          <AttachmentButton disabled={disableAttachments} onFiles={draft.addFiles} />
          {commands.button}
          {tools}
        </div>
        <span className={styles.spacer} />
        {settings && <div className={styles.settingsControls}>{settings}</div>}
        <MessageAction {...action} />
      </div>
    </div>
  </div>;
}
