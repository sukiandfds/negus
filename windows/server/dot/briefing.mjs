import { createHash } from 'node:crypto';
import path from 'node:path';
import { denied } from '../external-assistant/access.mjs';
import { projectData, projectsFor } from '../external-assistant/project-data.mjs';
import { chatUrl, groupUrl, taskChatUrl } from '../conversations/links.mjs';
import { turnOutcomes } from '../execution/protocol.mjs';
import { createStateWriter, readJsonFile } from '../persistence/json-file.mjs';

const sections = { needsAttention: '按需处理', active: '进行中', results: '已有结果', planned: '计划', history: '历史异常' };
const badRequest = message => Object.assign(Error(message), { statusCode: 400, publicWorkError: true });
const revisionFor = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
const byRecent = (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.id.localeCompare(b.id);
const taskKinds = new Set(['delegation', 'assistant', 'followup']);
const time = value => {
  const date = new Date(typeof value === 'number' && value > 0 && value < 1e12 ? value * 1000 : value);
  return value && Number.isFinite(date.valueOf()) ? date.toISOString() : null;
};

function displayState(task, live) {
  if (task.cancelRequested && task.state === 'interrupted') return ['results', 'stopped', '已停止'];
  if (task.state === 'stopping' || (task.cancelRequested && !turnOutcomes.has(task.state)))
    return ['active', 'stopping', '正在停止'];
  if (task.state === 'failed') return ['history', 'failed', '执行失败'];
  if (task.state === 'interrupted') return ['history', 'interrupted', '执行中断'];
  if (task.state === 'completed') return ['results', 'completed', '已完成'];
  if (task.state === 'needs-reconciliation') return ['needsAttention', 'reconciliation', '执行状态待核对'];
  if (live?.active && live.phase === 'waitingOnApproval') return ['needsAttention', 'approval', '等待确认'];
  if (live?.active && live.phase === 'waitingOnUserInput') return ['needsAttention', 'input', '等待您回复'];
  if (task.state === 'queued') return ['planned', 'queued', '排队中'];
  if (task.state === 'paused') return ['planned', 'paused', '已暂停'];
  if (task.state === 'recovering') return ['active', 'recovering', '正在恢复'];
  if (task.state === 'starting') return ['active', 'starting', '正在启动'];
  if (task.state === 'running') return ['active', 'running', '执行中'];
  return ['needsAttention', 'unknown', '记录状态待核对'];
}

export function createDot({ projectRoot, directory, tasks, roomDirectory, multiAgentDirectory, execution, schedules,
  events, workspaceToken, broadcast }) {
  const data = projectData({ tasks, roomDirectory, multiAgentDirectory });
  const file = path.join(projectRoot, 'runtime', 'dot-follows.json');
  let state, loading;
  const load = () => state || (loading ??= readJsonFile(file, { follows: {} }).then(value => state = value)
    .finally(() => { loading = undefined; }));
  // Share one store instance across web and every MCP transport.
  const writer = createStateWriter(file, () => state, next => { state = next; });
  const summarize = (value, limit = 320) => {
    if (typeof value !== 'string') return undefined;
    let clean = workspaceToken ? value.replaceAll(workspaceToken, '[已隐藏]') : value;
    clean = clean.replace(/([?&](?:token|access|api_key)=)[^&#\s)]+/gi, '$1[已隐藏]')
      .replace(/(bearer\s+)[A-Za-z0-9._~+/-]{16,}/gi, '$1[已隐藏]').replace(/\s+/g, ' ').trim();
    return clean.length > limit ? clean.slice(0, limit - 1) + '…' : clean || undefined;
  };

  async function visible(scope, { onlyFollowed, scheduled }) {
    const { follows } = await load();
    const projects = scope.projects ?? await projectsFor(directory, () => true);
    const projectIds = new Set(projects.map(project => project.projectId));
    const employeeNames = new Map(projects.filter(p => p.employeeId).map(p => [p.employeeId, p.name]));
    const assistant = projects.find(p => p.employeeId === 'negus-assistant');
    const threadLinks = new Map(projects.flatMap(p => p.conversations.filter(c => c.threadId).map(c => [c.threadId, {
      projectId: c.targetProjectId || p.projectId, threadId: c.threadId, conversationId: c.conversationId, agentId: c.agentId || p.employeeId,
    }])));
    const roomIds = new Set(projects.flatMap(p => data.rooms(p).map(room => room.id)));
    const items = new Map();
    const ledgers = new Map();

    if (!onlyFollowed || Object.keys(follows).length) for (const project of projects) {
      for (const { service, roomId, allows } of data.services(project, true)) {
        if (!ledgers.has(service)) ledgers.set(service, {
          tasks: service.tasks(),
          deliveries: new Map((service.deliveries?.() || []).map(d => [d.taskId, d])),
        });
        const ledger = ledgers.get(service);
        for (const task of ledger.tasks) {
          const key = 'task:' + task.id;
          if (items.has(key) || (onlyFollowed && !Object.hasOwn(follows, key))
            || (!taskKinds.has(task.kind) && !(roomId && !['external', 'continuation'].includes(task.kind)))
            || task.archived || !allows(task)) continue;
          const source = task.source || {};
          const sourceBinding = threadLinks.get(source.threadId);
          const workProject = task.workProjectId || source.projectId;
          const sourceRoom = source.roomId || roomId;
          if ((workProject && workProject !== project.projectId)
            || (source.projectId && !projectIds.has(source.projectId))
            || (sourceRoom && !roomIds.has(sourceRoom))
            || (source.threadId && !sourceBinding && !sourceRoom)) continue;
          // Legacy handoffs belong to the source conversation. A personal
          // employee grant alone does not expose someone else's project work.
          if (!workProject && !sourceRoom && sourceBinding && sourceBinding.projectId !== project.projectId) continue;
          const threadId = task.runtime?.threadId || task.threadId;
          const status = threadId && task.runtime?.turnId ? execution?.getStatus(threadId) : null;
          const live = status?.turnId === task.runtime?.turnId ? status : null;
          const receipt = ledger.deliveries.get(task.id);
          const [section, executionState, executionLabel] = displayState(task, live);
          // Delivery is independent of execution. Preserve the existing MCP state and read receipts.
          const deliveryFailed = receipt?.state === 'failed' && executionState !== 'stopped';
          const state = deliveryFailed ? 'deliveryFailed' : executionState;
          const label = deliveryFailed ? executionLabel + ' · 回传失败' : executionLabel;
          const progress = task.progress?.at(-1);
          const waiting = executionState === 'approval' || executionState === 'input';
          const updatedAt = [task.updatedAt, progress?.createdAt, waiting && live.updatedAt].map(time).filter(Boolean).sort().at(-1);
          const taskBinding = threadLinks.get(threadId);
          const origin = sourceRoom ? { roomId: sourceRoom } : sourceBinding || taskBinding;
          const taskHref = taskBinding ? chatUrl(taskBinding) : workProject === project.projectId ? taskChatUrl(task) : undefined;
          const href = origin?.roomId ? groupUrl(origin.roomId) : sourceBinding ? chatUrl(sourceBinding) : taskHref || undefined;
          items.set(key, {
            id: key, taskId: task.id, projectId: project.projectId, projectName: project.name, section, state, executionState, label,
            title: summarize(task.title, 140) || '未命名任务',
            owner: summarize(task.agentName || employeeNames.get(task.agentId) || task.agentId, 100) || '后台执行者',
            updatedAt, summary: summarize(executionState === 'stopped' ? '' : task.error || task.result || progress?.text),
            href, destination: origin?.roomId ? '回原群' : sourceBinding ? '回原对话' : '打开任务对话',
            ...(deliveryFailed && { resultSummary: summarize(task.result), deliveryError: summarize(receipt.error) }),
            ...(taskHref && taskHref !== href && { taskHref }),
            revision: revisionFor(state, task.updatedAt, progress?.id, deliveryFailed && receipt.error, waiting && live.updatedAt),
          });
        }
      }
    }

    let scheduleIssue;
    if (scheduled && schedules) {
      try {
        const plan = await schedules();
        if (plan.warnings?.length) scheduleIssue = '部分日程数据读取不完整。可在原自动化入口核对。';
        for (const record of plan.items) {
          const binding = threadLinks.get(record.threadId);
          if (!binding || record.status !== 'ACTIVE') continue;
          const project = projects.find(p => p.projectId === binding.projectId);
          const key = 'schedule:' + record.id;
          items.set(key, {
            id: key, projectId: project.projectId, projectName: project.name, section: 'planned', state: 'scheduled',
            title: summarize(record.name, 140) || '定期任务', owner: project.name,
            label: '定期任务', updatedAt: time(record.lastRunAt), nextAt: time(record.nextRunAt),
            href: chatUrl(binding), destination: '回原对话',
          });
        }
      } catch { scheduleIssue = '日程读取失败。请刷新简报重试。'; }
    }
    return { assistant, items, scheduleIssue };
  }

  async function briefing(scope = {}, { project, updatesOnly = false } = {}) {
    if (updatesOnly && !Object.keys((await load()).follows).length) return { unreadCount: 0, updates: [] };
    const { assistant, items, scheduleIssue } = await visible(scope, { onlyFollowed: updatesOnly, scheduled: !updatesOnly });
    const { follows } = await load();
    const rows = [...items.values()].filter(row => !project || row.projectId === project).map(row => ({
      ...row, followed: Boolean(follows[row.id]), unread: Boolean(follows[row.id] && follows[row.id].seen !== row.revision),
    })).sort(byRecent);
    const updates = rows.filter(row => row.unread);
    const result = { unreadCount: updates.length, updates: updatesOnly ? updates.slice(0, 3).map(({ id, label, revision }) => ({ id, label, revision })) : updates };
    if (updatesOnly) return result;
    // A pending decision takes precedence over the latest followed result.
    const focus = rows.find(row => row.executionState === 'approval' || row.executionState === 'input')
      ?? updates[0] ?? rows.find(row => row.section === 'active')
      ?? rows.find(row => row.executionState === 'completed' && (row.taskHref || row.href));
    return { ...result, checkedAt: new Date().toISOString(), scheduleIssue,
      focusId: focus?.id,
      assistant: assistant && (!project || project === assistant.projectId) ? {
        agentId: assistant.employeeId, projectId: assistant.projectId, threadId: assistant.mainThreadId,
        conversationId: assistant.mainConversationId,
      } : null,
      sections: Object.entries(sections).map(([id, label]) => ({ id, label, items: rows.filter(row => row.section === id) })),
    };
  }

  async function follow(scope, { item, action, revision }, actor, project, checkGrant) {
    if (typeof item !== 'string' || item.length > 250 || !['follow', 'unfollow', 'read'].includes(action))
      throw badRequest('请选择任务与关注操作');
    if (action === 'read' && (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)))
      throw badRequest('请先读取简报，再标记这条更新已阅');
    const { items } = await visible(scope, { onlyFollowed: false, scheduled: false });
    const row = items.get(item);
    if (!row || (project && row.projectId !== project)) throw denied();
    const saved = await writer.update(async data => {
      await checkGrant?.();
      const current = data.follows[item];
      if (action === 'read' && (!current || revision !== row.revision))
        throw Object.assign(Error('任务已有新变化，请刷新简报后再标记已阅'), { statusCode: 409, publicWorkError: true });
      if (action === 'unfollow') delete data.follows[item];
      else if (action === 'read' || !current) data.follows[item] = { seen: row.revision, actor, at: new Date().toISOString() };
      return data.follows[item];
    });
    await events?.append(row.projectId, { actor, tool: 'dot_follow.' + action, state: 'completed', objectId: item });
    broadcast?.({ type: 'feature_changed', feature: 'dot_follow' });
    return { id: item, followed: Boolean(saved), unread: Boolean(saved && saved.seen !== row.revision), actor };
  }

  return { briefing, follow };
}
