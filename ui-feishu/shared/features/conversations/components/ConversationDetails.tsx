import { DetailStats } from '../../status-panel/DetailsDrawer';
import { StatusPanel } from '../../status-panel/StatusPanel';
import { Activity, Archive, MessageCircle } from 'lucide-react';
import { EmployeeCapabilityPanel } from '../../employee-capabilities/components/EmployeeCapabilityPanel';
import { EmployeeGrowthPanel } from '../../employee-growth/components/EmployeeGrowthPanel';
import type { ConversationState } from '../../project-directory/model/workspaceTypes';

type Props = { actions: React.ReactNode; exitProps: React.HTMLAttributes<HTMLElement>; c: ConversationState; agentId: string; conversationId?: string; selectedName: string; onClose: () => void };

export function ConversationDetails({ actions, exitProps, c, agentId, conversationId = '', selectedName, onClose }: Props) {
  const last = c.contextStatus.lastSuccessfulSettings;
  return <StatusPanel actions={actions} exitProps={exitProps} key={agentId ? `${c.selectedId}:${conversationId}` : c.selectedId}
    agentId={agentId} subtitle={agentId ? c.session?.title || '尚未选择对话' : undefined}
    thread={c.selectedId} conversationId={agentId ? conversationId : undefined}
    revision={c.session?.threadId === c.selectedId ? c.session.sourceRevision || c.session.updatedAt : ''}
    connected={c.connected} status={c.executionStatus} context={c.contextStatus} goal={c.goal}
    onStop={c.interrupt} name={selectedName} onClose={onClose} controls={<>
      <DetailStats rows={[
        { icon: <MessageCircle size={15} />, label: '消息记录', value: c.session?.messageCount ?? '—' },
        { icon: <Activity size={15} />, label: '连接状态', value: c.connected ? '已连接' : '正在连接' },
      ]} />
      {last && <DetailStats rows={[{
        label: '最后成功发送',
        value: [last.providerName || last.modelProviderId || '当前配置', last.model.split('::').at(-1)].join(' · '),
      }]} />}
      {agentId ? <><EmployeeCapabilityPanel employeeId={agentId} /><EmployeeGrowthPanel employeeId={agentId} /></> : <>
          {c.session && <button className="detail-action" disabled={c.archiveBusyIds.has(c.selectedId)} onClick={() => void (c.session?.archived ? c.unarchiveSession(c.selectedId) : c.archiveSession(c.selectedId))}><Archive size={16} />{c.session.archived ? '恢复对话' : '归档对话'}</button>}
          {c.archiveError && <p className="detail-archive-error" role="alert">{c.archiveError}</p>}
      </>}
    </>} />;
}
