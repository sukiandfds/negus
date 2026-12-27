import { StatusPanel } from '../../status-panel/StatusPanel';
import { Activity, Archive, MessageCircle } from 'lucide-react';
import { EmployeeCapabilityPanel } from '../../employee-capabilities/components/EmployeeCapabilityPanel';
import { EmployeeGrowthPanel } from '../../employee-growth/components/EmployeeGrowthPanel';
import { Avatar } from '../../../components/Avatar';
import type { ConversationState } from '../../project-directory/model/workspaceTypes';

type Props = { actions: React.ReactNode; exitProps: React.HTMLAttributes<HTMLElement>; c: ConversationState; agentId: string; conversationId?: string; selectedName: string; onClose: () => void };

export function ConversationDetails({ actions, exitProps, c, agentId, conversationId = '', selectedName, onClose }: Props) {
  const information = <>
          <div className="detail-stats"><span><MessageCircle size={15} />消息记录<strong>{c.session?.messageCount ?? '—'}</strong></span><span><Activity size={15} />连接状态<strong>{c.connected ? '已连接' : '正在连接'}</strong></span></div>
          {c.contextStatus.lastSuccessfulSettings && <div className="detail-stats"><span>最后成功发送<strong>{c.contextStatus.lastSuccessfulSettings.providerName || c.contextStatus.lastSuccessfulSettings.modelProviderId || '当前配置'} · {c.contextStatus.lastSuccessfulSettings.model.split('::').at(-1)}</strong></span></div>}
  </>;
  if (!agentId) return <StatusPanel actions={actions} exitProps={exitProps} key={c.selectedId} thread={c.selectedId} revision={c.session?.threadId===c.selectedId ? c.session.sourceRevision||c.session.updatedAt : ''} connected={c.connected} status={c.executionStatus} context={c.contextStatus} goal={c.goal} onStop={c.interrupt} name={selectedName} onClose={onClose} controls={<>{information}
          {c.session && <button className="detail-action" disabled={c.archiveBusyIds.has(c.selectedId)} onClick={() => void (c.session?.archived ? c.unarchiveSession(c.selectedId) : c.archiveSession(c.selectedId))}><Archive size={16} />{c.session.archived ? '恢复对话' : '归档对话'}</button>}
          {c.archiveError && <p className="detail-archive-error" role="alert">{c.archiveError}</p>}</>}/>;
  return <StatusPanel actions={actions} exitProps={exitProps} key={`${c.selectedId}:${conversationId}`} thread={c.selectedId} conversationId={conversationId} revision={c.session?.threadId===c.selectedId ? c.session.sourceRevision||c.session.updatedAt : ''} connected={c.connected} status={c.executionStatus} context={c.contextStatus} goal={c.goal} onStop={c.interrupt} name={selectedName} onClose={onClose} controls={<>
          <div className="profile-card"><Avatar name={selectedName} agentId={agentId} size="large" /><h3>{selectedName}</h3><span>{c.session?.title || '尚未选择对话'}</span></div>
          {information}
          {agentId && <><EmployeeCapabilityPanel employeeId={agentId} /><EmployeeGrowthPanel employeeId={agentId} /></>}
        </>} />;
}
