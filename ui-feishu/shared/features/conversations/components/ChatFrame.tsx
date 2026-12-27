import type { Conversation } from '../../project-directory/model/workspaceTypes';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { ChatHeader } from './ChatHeader';
import { ForwardMessageDialog } from './ForwardMessageDialog';
import { RenameBar } from './WorkspaceActions';

type Props = {
  inactive?: boolean;
  header: ComponentProps<typeof ChatHeader>;
  headerKey?: string;
  rename?: Omit<ComponentProps<typeof RenameBar>, 'label'>;
  renameError?: string;
  focus?: ReactNode;
  messageRef?: Ref<HTMLDivElement>;
  children: ReactNode;
  files?: ReactNode;
  selection: ReactNode;
  composer: ReactNode;
  details: ReactNode;
  forward: ComponentProps<typeof ForwardMessageDialog<Conversation>>;
  dialogs?: ReactNode;
  loading?: string;
};

export function ChatFrame({ inactive, header, headerKey, rename, renameError, focus, messageRef, children,
  files, selection, composer, details, forward, dialogs, loading }: Props) {
  const style = header.tab === 'files' ? { display: 'none' } : undefined;
  return <div className="chat-surface" hidden={inactive}>
    <section className="chat-workspace" aria-label={header.label === '群聊' ? '群聊工作区' : '聊天工作区'}>
      <ChatHeader key={headerKey} {...header} />
      {rename && <RenameBar label={header.label} {...rename} />}
      {renameError && <p className="list-error" role="alert">{renameError}</p>}
      <div className="chat-content-row">
        <div className="chat-primary">
          {loading ? <div className="list-empty">{loading}</div> : <>
            {focus}
            <div ref={messageRef} className="chat-messages" style={style}>{children}</div>
            {files}
            <div className="chat-composer" style={style}>{selection}{composer}</div>
          </>}
        </div>
        {details}
      </div>
      <ForwardMessageDialog {...forward} />
      {dialogs}
    </section>
  </div>;
}
