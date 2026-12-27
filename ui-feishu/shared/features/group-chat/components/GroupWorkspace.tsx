import { usePresence } from '../../../shared/hooks/useMotion';
import { contentPreview } from '../../../../../windows/server/conversations/content-preview.mjs';
import { useEffect, useRef, useState } from 'react';
import { FolderKanban, MessageCircle, UserRound, Users, X } from 'lucide-react';
import { useGroupRoom } from '../hooks/useGroupRoom';
import { MessageTimeline } from './MessageTimeline';
import { GroupComposer, type GroupComposerCopy } from './GroupComposer';
import type { GroupAgent, GroupMember, GroupMessage } from '../model/types';
import { ForwardMessageDialog } from '../../conversations/components/ForwardMessageDialog';
import { WorkspaceActions, RenameBar, useMessageSelection } from '../../conversations/components/WorkspaceActions';
import { groupForwardText } from '../../../../../windows/server/conversation-forward/selection.mjs';
import { postJson } from '../../../shared/api/http';
import { createClientId } from '../../../shared/id/clientId';
import { conversationKey } from '../../project-directory/model/conversationDirectory';
import type { ChatRoom } from '../hooks/useGroupChats';
import type { Conversation } from '../../project-directory/model/workspaceTypes';
import { OccupationNotice } from '../../conversations/components/OccupationNotice';
import { ChatHeader } from '../../conversations/components/ChatHeader';

const feishuGroupComposerCopy: Partial<GroupComposerCopy> = {
  placeholder: '发送群消息，也可以 @ 指定员工',
  stopLabel: '停止群内全部任务',
  stopDetail: '终止群内正在运行和排队的任务',
};

function GroupDetails({
  exitProps,
  roomName,
  projectName,
  creator,
  agents,
  members,
  messageCount,
  onClose,
}: {
  exitProps: React.HTMLAttributes<HTMLElement>;
  roomName: string;
  projectName: string;
  creator?: string;
  agents: GroupAgent[];
  members: GroupMember[];
  messageCount: number;
  onClose: () => void;
}) {
  return (
    <aside {...exitProps} className="detail-panel" aria-label="群聊详情">
      <header>
        <h2>群聊详情</h2>
        <button className="icon-button" aria-label="关闭群聊详情" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <div className="profile-card">
        <span className="avatar large" style={{ background: '#7465a6' }}>
          <Users size={28} />
        </span>
        <h3>{roomName}</h3>
        <span>群聊</span>
      </div>
      <div className="detail-stats">
        <span>
          <FolderKanban size={15} />
          所属项目<strong>{projectName || '未关联项目'}</strong>
        </span>
        {creator && (
          <span>
            <UserRound size={15} />
            创建者<strong>{creator}</strong>
          </span>
        )}
        <span>
          <Users size={15} />
          Agent<strong>{agents.length}</strong>
        </span>
        <span>
          <UserRound size={15} />
          成员<strong>{members.length}</strong>
        </span>
        <span>
          <MessageCircle size={15} />
          消息<strong>{messageCount}</strong>
        </span>
      </div>
    </aside>
  );
}

export function GroupWorkspace({
  room,
  projectName,
  forwardTargets = [],
  onOpenTarget,
  onBack,
  onShare,
  onRename,
}: {
  room: ChatRoom;
  projectName: string;
  forwardTargets?: Conversation[];
  onOpenTarget?: (target: Conversation) => Promise<boolean>;
  onBack: () => void;
  onShare: () => void;
  onRename: (name: string) => Promise<unknown>;
}) {
  const group = useGroupRoom(room.id);
  const [quote, setQuote] = useState<(NonNullable<GroupMessage['replyTo']> & { preview: string }) | null>(null);
  const [sent, setSent] = useState(0);
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const drawer = usePresence(detailsOpen);
  const [editingMessage, setEditingMessage] = useState<GroupMessage | null>(null);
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
  } = useMessageSelection(room.id);
  const forwardRequestRef = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => {
    group.selectRoom(room.id);
  }, [room.id, group.selectRoom]);
  useEffect(() => {
    setQuote(null);
    setEditingMessage(null);
    clearSelection();
    setForwardDialog(false);
    setForwardError('');
    setRenameDraft(null);
    setDetailsOpen(false);
  }, [room.id]);
  const snapshot = group.snapshot?.room.id === room.id ? group.snapshot : null;

  const roomName = room.name || snapshot?.room.name || '未命名群聊';
  const forward = async (target: Conversation) => {
    if (!snapshot || (!target.roomId && !target.threadId) || !selectedIds?.size || forwardBusy) return;
    const ids = [...selectedIds];
    const requestKey = JSON.stringify([room.id, conversationKey(target), ...ids]);
    if (forwardRequestRef.current?.key !== requestKey) {
      forwardRequestRef.current = { key: requestKey, id: createClientId('group-forward') };
    }
    setForwardBusy(true);
    setForwardError('');
    try {
      if (target.roomId) {
        const accepted = await group.forward(room.id, target.roomId, ids, forwardRequestRef.current.id);
        if (!accepted) {
          setForwardError(group.error || '转发失败，请重试');
          return;
        }
      } else {
        const selected = snapshot.messages.filter(message => selectedIds.has(message.id));
        const text = groupForwardText(`${snapshot.room.name}（群聊）`, selected);
        await postJson('/api/session/message', {
          threadId: target.threadId,
          conversationId: target.conversationId || '',
          text,
          attachmentIds: [],
          submissionId: forwardRequestRef.current.id,
        });
      }
      forwardRequestRef.current = null;
      clearSelection();
      setForwardDialog(false);
      await onOpenTarget?.(target);
    } catch (reason) {
      setForwardError(reason instanceof Error ? reason.message : '转发失败，请重试');
    } finally {
      setForwardBusy(false);
    }
  };
  const saveName = async (name: string) => {
    if (!name || renameBusy) return;
    setRenameBusy(true);
    setRenameError('');
    try {
      await onRename(name);
      setRenameDraft(null);
    } catch (reason) {
      setRenameError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRenameBusy(false);
    }
  };
  return (
    <section className="chat-workspace group-workspace" aria-label="群聊工作区">
      <ChatHeader
        avatar={
          <span className="avatar small" style={{ background: '#7465a6' }}>
            <Users size={22} />
          </span>
        }
        title={roomName}
        subtitle={[projectName, `${snapshot?.agents.length || 0} 位员工`].filter(Boolean).join(' · ')}
        onBack={onBack}
        actions={
          <WorkspaceActions
            label="群聊"
            details={detailsOpen}
            onShare={onShare}
            renameDisabled={renameBusy}
            detailsDisabled={!snapshot}
            onRename={() => {
              setRenameDraft(roomName === '未命名群聊' ? '' : roomName);
              setRenameError('');
            }}
            onToggleDetails={() => setDetailsOpen(open => !open)}
          />
        }
      />
      {renameDraft !== null && (
        <RenameBar label="群聊" lockCancel draft={renameDraft} setDraft={setRenameDraft} busy={renameBusy} onSave={saveName} />
      )}
      {renameError ? (
        <p className="list-error" role="alert">
          {renameError}
        </p>
      ) : null}
      <div className="chat-content-row">
        <div className="chat-primary">
          {snapshot ? (
            <>
              <div className="chat-messages">
                <MessageTimeline
                  active={true}
                  roomId={room.id}
                  messages={snapshot.messages}
                  currentMemberId={group.member?.id || ''}
                  streaming={group.streaming}
                  localSendVersion={sent}
                  history={snapshot.history}
                  historyLoading={group.historyLoading}
                  historyNavigation={group.historyNavigation}
                  focusRequest={group.focusRequest}
                  onLoadOlder={group.loadOlder}
                  onLoadNewer={group.loadNewer}
                  onReturnToLatest={group.returnToLatest}
                  onQuote={message =>
                    setQuote({
                      id: message.id,
                      authorName: message.authorName,
                      text: message.text.slice(0, 160),
                      preview: contentPreview(message).slice(0, 160),
                      sequence: message.sequence,
                    })
                  }
                  onEdit={message => {
                    setEditingMessage(message);
                    setQuote(null);
                  }}
                  editingMessageId={editingMessage?.id || ''}
                  selectedMessages={selectedIds}
                  onSelectMessage={toggleSelection}
                  onRetry={group.retry}
                  retryingMessageId={group.retryingMessageId}
                  unseenLiveCount={group.unseenLiveCount}
                />
                <OccupationNotice scope={room.id} />
              </div>
              <div className="chat-composer">
                {selectionBar}
                <GroupComposer
                  copy={feishuGroupComposerCopy}
                  disabled={group.sending}
                  busy={snapshot.agents.some(agent => agent.active)}
                  error={group.error}
                  notice={group.notice}
                  quote={quote}
                  editingMessage={editingMessage}
                  onClearQuote={() => setQuote(null)}
                  onCancelEdit={() => {
                    setEditingMessage(null);
                    setQuote(null);
                  }}
                  onSend={async (text, attachments, replyTo, finishUpload) => {
                    const accepted = await group.send(text, attachments, replyTo, finishUpload);
                    if (accepted) {
                      setSent(version => version + 1);
                      setQuote(null);
                    }
                    return accepted;
                  }}
                  onEdit={async (messageId, text) => {
                    const target = editingMessage?.id === messageId ? editingMessage : null;
                    if (!target) return false;
                    const accepted = await group.edit(target, text);
                    if (accepted) setEditingMessage(null);
                    return accepted;
                  }}
                  onInterrupt={group.interrupt}
                />
              </div>
            </>
          ) : (
            <div className="list-empty">{group.error || '正在读取群聊…'}</div>
          )}
        </div>
        {drawer.shown && snapshot ? (
          <GroupDetails exitProps={drawer.exitProps}
            roomName={roomName}
            projectName={projectName}
            creator={snapshot.room.creatorName}
            agents={snapshot.agents}
            members={snapshot.members}
            messageCount={snapshot.room.messageCount ?? snapshot.messages.length}
            onClose={() => setDetailsOpen(false)}
          />
        ) : null}
      </div>
      <ForwardMessageDialog
        open={forwardDialog}
        targets={forwardTargets}
        sourceId={room.id}
        busy={forwardBusy}
        error={forwardError}
        onClose={() => {
          if (!forwardBusy) setForwardDialog(false);
        }}
        onForward={target => void forward(target)}
      />
    </section>
  );
}
