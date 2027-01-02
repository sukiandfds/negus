import { usePresence } from '../../../shared/hooks/useMotion';
import { contentPreview } from '../../../../../windows/server/conversations/content-preview.mjs';
import { useEffect, useRef, useState } from 'react';
import { FolderKanban, MessageCircle, UserRound, Users } from 'lucide-react';
import { useGroupRoom } from '../hooks/useGroupRoom';
import { MessageTimeline } from './MessageTimeline';
import { GroupComposer, type GroupComposerCopy } from './GroupComposer';
import type { GroupAgent, GroupMember, GroupMessage } from '../model/types';
import { WorkspaceActions, useMessageSelection } from '../../conversations/components/WorkspaceActions';
import { groupForwardText } from '../../../../../windows/server/conversation-forward/selection.mjs';
import { postJson } from '../../../shared/api/http';
import { createClientId } from '../../../shared/id/clientId';
import { conversationKey } from '../../project-directory/model/conversationDirectory';
import type { ChatRoom } from '../hooks/useGroupChats';
import type { Conversation } from '../../project-directory/model/workspaceTypes';
import { DetailsDrawer, DetailStats, ProfileCard } from '../../status-panel/DetailsDrawer';
import { ChatFrame } from '../../conversations/components/ChatFrame';
import { GroupCoordinationPanel, holdLabel } from './GroupCoordinationPanel';
import type { GroupActiveWork, GroupReadProgress, GroupSharedState } from '../model/types';

const feishuGroupComposerCopy: Partial<GroupComposerCopy> = {
  placeholder: '发送群消息，也可以 @ 指定员工',
  stopLabel: '停止群内全部任务',
  stopDetail: '终止群内正在运行和排队的任务',
};

function GroupAvatar({ large = false }: { large?: boolean }) {
  return <span className={large ? 'avatar large' : 'avatar small'} style={{ background: '#7465a6' }}>
    <Users size={large ? 28 : 22} />
  </span>;
}

function GroupDetails({
  actions,
  exitProps,
  roomName,
  projectName,
  creator,
  agents,
  members,
  messageCount,
  shared,
  readProgress,
  activeWorks = [],
  holdBusy = false,
  onHold,
  onReveal,
  onClose,
}: {
  actions: React.ReactNode;
  exitProps: React.HTMLAttributes<HTMLElement>;
  roomName: string;
  projectName: string;
  creator?: string;
  agents: GroupAgent[];
  members: GroupMember[];
  messageCount: number;
  shared?: GroupSharedState;
  readProgress?: GroupReadProgress[];
  activeWorks?: GroupActiveWork[];
  holdBusy?: boolean;
  onHold: (active: boolean) => void;
  onReveal: (messageId?: string | null, sequence?: number) => void;
  onClose: () => void;
}) {
  return (
    <DetailsDrawer label="群聊详情" exitProps={exitProps} onClose={onClose} actions={actions}
      navigation={<strong>群聊详情</strong>}>
      <ProfileCard name={roomName} avatar={<GroupAvatar large />}>群聊</ProfileCard>
      <DetailStats rows={[
        { icon: <FolderKanban size={15} />, label: '所属项目', value: projectName || '未关联项目' },
        ...(creator ? [{ icon: <UserRound size={15} />, label: '创建者', value: creator }] : []),
        { icon: <Users size={15} />, label: 'Agent', value: agents.length },
        { icon: <UserRound size={15} />, label: '成员', value: members.length },
        { icon: <MessageCircle size={15} />, label: '消息', value: messageCount },
      ]} />
      <GroupCoordinationPanel
        shared={shared}
        readProgress={readProgress}
        agents={agents}
        activeWorks={activeWorks}
        holdBusy={holdBusy}
        onHold={onHold}
        onReveal={onReveal}
      />
    </DetailsDrawer>
  );
}

export function GroupWorkspace({
  room,
  projectName: directoryName,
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
  const [holdBusy, setHoldBusy] = useState(false);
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

  const roomName = room.name || snapshot?.room.name || (snapshot || group.error ? '未命名群聊' : '');
  const projectName = directoryName || (snapshot?.room.archived ? '' : snapshot?.project) || '';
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
  const setHold = async (active: boolean) => {
    if (holdBusy) return;
    setHoldBusy(true);
    try {
      await group.setHold(active, active ? '用户手动暂停当前目标' : '');
    } finally {
      setHoldBusy(false);
    }
  };
  const revealSharedSource = (messageId?: string | null, sequence?: number) => {
    if (!messageId) return;
    setDetailsOpen(false);
    void group.revealMessage({ id: messageId, sequence });
  };
  return (
    <ChatFrame
      header={{
        label: '群聊', avatar: <GroupAvatar />, onBack,
        subtitle: snapshot ? [projectName, `${snapshot.agents.length} 位员工`, holdLabel(snapshot.shared?.hold)].filter(Boolean).join(' · ') : '',
        controls: {
          name: roomName, details: detailsOpen, disabled: !snapshot,
          running: Boolean(snapshot?.agents.some(agent => agent.active)),
          toggleDetails: () => setDetailsOpen(open => !open),
        },
      }}
      rename={renameDraft === null ? undefined : {
        lockCancel: true, draft: renameDraft, setDraft: setRenameDraft, busy: renameBusy, onSave: saveName,
      }}
      renameError={renameError}
      loading={snapshot ? undefined : group.error || '正在读取群聊…'}
      selection={selectionBar}
      composer={snapshot && (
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
      )}
      details={drawer.shown && snapshot && (
        <GroupDetails exitProps={drawer.exitProps}
          actions={<WorkspaceActions label="群聊" renameDisabled={renameBusy}
            onShare={() => { setDetailsOpen(false); onShare(); }}
            onRename={() => {
              setDetailsOpen(false);
              setRenameDraft(roomName === '未命名群聊' ? '' : roomName);
              setRenameError('');
            }}
          />}
          roomName={roomName}
          projectName={projectName}
          creator={snapshot.room.creatorName}
          agents={snapshot.agents}
          members={snapshot.members}
          messageCount={snapshot.room.messageCount ?? snapshot.messages.length}
          shared={snapshot.shared}
          readProgress={snapshot.readProgress}
          activeWorks={snapshot.activeWorks}
          holdBusy={holdBusy}
          onHold={active => void setHold(active)}
          onReveal={revealSharedSource}
          onClose={() => setDetailsOpen(false)}
        />
      )}
      forward={{
        open: forwardDialog, targets: forwardTargets, sourceId: room.id, busy: forwardBusy, error: forwardError,
        onClose: () => { if (!forwardBusy) setForwardDialog(false); }, onForward: target => void forward(target),
      }}
    >
      {snapshot && (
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
      )}
    </ChatFrame>
  );
}
