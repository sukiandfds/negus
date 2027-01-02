import { routeForTask } from '../tasks/model-policy.mjs';

const clip = (value, length) => String(value || '').trim().slice(0, length);

export const publicTaskFailure = task => {
  if (task.state === 'interrupted') return '的任务已停止。如需继续，请重新发起。';
  if (task.state === 'failed') {
    const stage = task.runtime?.turnId ? '执行失败' : '启动失败';
    return `${stage}。请查看任务详情，处理后重试。`;
  }
  return '未返回完整回复。请重新发送。';
};

export function createGroupCoordination({ room, modelProviders, getKernel, closing, log }) {
  const roomId = room.info().id;
  const finalizingOwners = new Set();
  let statusQueue = Promise.resolve();
  const coordinationFor = source => {
    if (!source || source.parentTaskId || source.resultOf
      || ['continuation', 'delegation', 'followup'].includes(source.kind)) return null;
    return source.source?.coordination || null;
  };
  const publicDescendants = (kernel, rootId) => {
    const visible = new Set([rootId]);
    return kernel.descendants([rootId]).filter(task => {
      const parentId = task.parentTaskId || task.resultOf;
      if (task.background || !visible.has(parentId)) return false;
      visible.add(task.id);
      return true;
    });
  };
  const rootTaskOf = task => {
    if (!task) return null;
    const seen = new Set();
    let current = task;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      const parentId = current.parentTaskId || current.resultOf;
      const parent = parentId ? getKernel()?.get(parentId) : null;
      if (!parent) break;
      current = parent;
    }
    return current;
  };
  const isDelegatedOwner = task => Boolean(task && !task.parentTaskId && !task.resultOf
    && task.publication?.role !== 'owner-final'
    && (task.source?.coordination?.assignments?.length
      || getKernel().children(task.id).some(child => !child.background)));
  const statusTextFor = (task, text) => String(text || `${room.getAgent(task.agentId)?.name || task.agentId}正在执行任务。`).trim();
  const writeOwnerStatus = async (task, text, { failure = false, attachments } = {}) => {
    const root = rootTaskOf(task);
    if (!root) return null;
    const owner = getKernel().get(root.id) || root;
    const notice = owner.progress?.findLast(item => item.phase === 'group-notice');
    const status = attachments?.length && !text ? '' : statusTextFor(owner, text);
    const publicText = notice && !status.includes(notice.text) ? `${notice.text}\n\n${status}` : status;
    const sourceMessage = owner.source?.messageId ? room.getMessage(owner.source.messageId) : null;
    return (await room.addMessageWithStatus({
      type: 'agent', authorId: owner.agentId, authorName: room.getAgent(owner.agentId)?.name,
      agentId: owner.agentId, workId: owner.id, itemId: 'public-status', phase: 'commentary',
      replyTo: sourceMessage ? { id: sourceMessage.id } : null, preserveText: true,
      text: publicText, attachments, failure, replaceExisting: true,
    })).message;
  };
  const delegationSource = source => {
    const value = { ...source.source, roomId, agentId: source.agentId,
      actor: { id: source.agentId, name: room.getAgent(source.agentId)?.name || source.agentId } };
    delete value.coordination;
    return value;
  };
  const workerName = task => room.getAgent(task.agentId)?.name || task.agentId;
  const refreshWorkStatus = async taskId => {
    const kernel = getKernel();
    const task = kernel?.get(taskId);
    const owner = rootTaskOf(task);
    if (!owner || !isDelegatedOwner(owner) || ['failed', 'interrupted'].includes(owner.state)) return;
    if (task.id === owner.id) return;
    // A same-agent handoff background task is an internal continuation, not
    // a public child in the owner's coordinated delivery. Its lifecycle must
    // not replace the owner's final answer with a child failure.
    if (task.background) return;
    if (task.publication?.role === 'owner-final') {
      if (task.state === 'running') return writeOwnerStatus(owner, '负责人正在核对最终交付。');
      if (['queued', 'starting'].includes(task.state))
        return writeOwnerStatus(owner, '子任务和复验已结束，等待负责人核对交付。');
      return;
    }
    const children = publicDescendants(kernel, owner.id)
      .filter(row => row.publication?.role !== 'owner-final');
    if (!children.length) return;
    const states = [
      ['排队等待', children.filter(row => ['queued', 'starting', 'paused'].includes(row.state))],
      ['正在执行', children.filter(row => row.state === 'running')],
      ['等待核对', children.filter(row => ['recovering', 'needs-reconciliation'].includes(row.state))],
      ['正在停止', children.filter(row => row.state === 'stopping')],
      ['已完成', children.filter(row => row.state === 'completed')],
    ].filter(([, rows]) => rows.length).map(([label, rows]) =>
      `${label}：${[...new Set(rows.map(workerName))].join('、')}。`);
    const blocked = children.filter(row => ['failed', 'interrupted'].includes(row.state));
    for (const row of blocked) states.push(workerName(row) + publicTaskFailure(row));
    if (states.length) return writeOwnerStatus(owner, states.join(''), { failure: Boolean(blocked.length) });
  };
  const publishWorkStatus = taskId => {
    // Kernel events arrive independently and in bursts. Reading and writing
    // status in arrival order lets an older async read overwrite newer state.
    const job = statusQueue.catch(() => {}).then(() => refreshWorkStatus(taskId));
    statusQueue = job;
    return job;
  };
  const coordinationInstructions = task => {
    const plan = task.source?.coordination;
    if (!plan || task.parentTaskId || task.resultOf
      || ['continuation', 'delegation', 'followup'].includes(task.kind)) return '';
    if (plan.reason === 'clarification') {
      return `用户要求多人协作，但当前消息没有明确实际工作内容或岗位，不能自行固定员工分工，也不能自己包办。请在群内用一条简短消息询问需要哪些具体工作、由哪些岗位负责；不要创建员工任务，不要假装已经分工。用户说明具体工作后，再按实际能力创建任务。`;
    }
    if (!plan.assignments?.length) return '';
    const calls = plan.assignments.map(({ agentId, requestId, title, instructions }) =>
      ({ action: 'delegate_task', agentId, requestId, title, instructions, notifySource: false }));
    return `本次消息已识别为明确多人协作或跨岗位任务。逐项把下列对象直接作为 mcp__negus__source_task 的参数：${JSON.stringify(calls)}。每个 requestId 只调用一次，不要扩大到未列出的员工。群聊过程、子任务结果和最终交付由系统按任务来源统一处理；你的回复不要向群聊重复分工、过程或提前宣称完成。`;
  };
  const scheduleOwnerFinalization = async taskId => {
    if (closing()) return;
    const changed = getKernel().get(taskId);
    const root = rootTaskOf(changed);
    if (!root || !isDelegatedOwner(root) || finalizingOwners.has(root.id)) return;
    finalizingOwners.add(root.id);
    try {
      const currentRoot = getKernel().get(root.id);
      const descendants = publicDescendants(getKernel(), root.id);
      if (!descendants.length || descendants.some(task => task.state !== 'completed')) return;
      if (currentRoot?.state !== 'completed') return;
      const descendantIds = new Set(descendants.map(task => task.id));
      if (getKernel().deliveries().some(delivery => descendantIds.has(delivery.taskId) && delivery.state !== 'delivered')) return;
      const finalizers = descendants.filter(task => task.publication?.role === 'owner-final');
      const latestFinal = finalizers.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))[0];
      if (latestFinal && !getKernel().hasChildren(latestFinal.id)) return;
      const results = descendants.filter(task => task.state === 'completed').map(task => ({
        agent: room.getAgent(task.agentId)?.name || task.agentId,
        title: task.title,
        result: clip(task.result, 6000),
      }));
      await getKernel().enqueue({
        kind: 'continuation', requestKey: `group-final:${root.id}:${finalizers.length + 1}`, conversationId: roomId,
        lane: `${roomId}:${root.agentId}`, agentId: root.agentId, parentTaskId: root.id,
        title: `${root.title} · 最终交付`, instructions:
          `子任务和复验均已结束。请按用户原始要求核对下列结果，由你作为本次工作负责人向群聊交付一次最终结果。不要再委派相同工作，不要向群聊汇报过程、分项流水账或复述员工原文；先用短句给出已核实的结果和对用户的影响，只附必要依据、重要风险和待决策事项。\n用户原始要求：${clip(root.source?.messageId ? room.getMessage(root.source.messageId)?.text : root.instructions, 3000)}\n此前公开的风险或待决策事项：${JSON.stringify((currentRoot.progress || []).filter(item => item.phase === 'group-notice').map(item => item.text))}\n子任务结果：${JSON.stringify(results)}`,
        source: root.source, publication: { role: 'owner-final', ownerTaskId: root.id },
        suppressContinuation: true, ...(root.modelProviderId ? { modelProviderId: root.modelProviderId } : {}),
        ...(root.model ? { model: root.model } : {}), ...(root.reasoningEffort ? { reasoningEffort: root.reasoningEffort } : {}),
        ...(root.taskRouting ? { taskRouting: root.taskRouting } : {}),
      });
    } finally {
      finalizingOwners.delete(root.id);
    }
  };
  const ensureCoordinatedDelegations = async task => {
    const plan = task.source?.coordination;
    const current = getKernel().get(task.id);
    if (!plan?.assignments?.length || task.agentId !== plan.receptionId || task.parentTaskId || task.resultOf
      || ['continuation', 'delegation', 'followup'].includes(task.kind) || !current || current.cancelRequested) return [];
    const children = getKernel().children(task.id);
    const missing = plan.assignments.filter(assignment => !children.some(candidate => candidate.agentId === assignment.agentId));
    for (const assignment of missing) {
      const selection = await routeForTask(modelProviders, room.getAgent(assignment.agentId), {}, getKernel().summaries());
      await getKernel().delegate(task.id, {
        requestId: assignment.requestId, agentId: assignment.agentId, title: assignment.title,
        instructions: assignment.instructions, coordinationRole: assignment.focus,
        ...selection,
        suppressContinuation: true, source: delegationSource(task),
      });
    }
    if (missing.length) log({ event: 'coordination_delegation_fallback', taskId: task.id,
      agentIds: missing.map(assignment => assignment.agentId) });
    return missing;
  };
  return { coordinationFor, rootTaskOf, isDelegatedOwner, writeOwnerStatus, delegationSource, publishWorkStatus,
    scheduleOwnerFinalization, ensureCoordinatedDelegations, coordinationInstructions };
}
