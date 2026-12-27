import type { ProjectRuntimeStatus } from './types';
import { timeOfDay } from '../../../shared/format/dateTime';
const monthDayFormatter = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' });
export const compactTime = (value?: string | null) => {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? timeOfDay(date)
    : monthDayFormatter.format(date);
};

const compactingLabel = "正在压缩对话...";

export const conversationStatus = (status?: ProjectRuntimeStatus, contextPhase?: string, projectRoot = '') =>
  status?.phase === 'waitingOnApproval' || status?.phase === 'waitingOnUserInput' ? '等待用户确认...'
    : contextPhase === 'compacting' ? compactingLabel
    : status?.active && !['submitted', 'unknown'].includes(status.phase || '')
      ? status.label?.startsWith('正在') ? status.label : '助手正在运行...'
      : projectRoot ? `所属项目:${projectRoot.split(/[\\/]/).filter(Boolean).at(-1) || '未关联'}` : '';

export const conversationHeaderStatus = (status: ProjectRuntimeStatus, listLabel?: string) =>
  conversationStatus(status) || (listLabel === compactingLabel ? undefined : listLabel);
