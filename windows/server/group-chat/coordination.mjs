import { terminalStates } from '../tasks/task-kernel.mjs';
import { routeForTask } from '../tasks/model-policy.mjs';

const clip = (value, length) => String(value || '').trim().slice(0, length);

export function createGroupCoordination({ room, modelProviders, getKernel, closing, log }) {
  const roomId = room.info().id;
  const finalizingOwners = new Set();
  const coordinationFor = source => {
    if (!source || source.parentTaskId || source.resultOf
      || ['continuation', 'delegation', 'followup'].includes(source.kind)) return null;
    return source.source?.coordination || null;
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
    && (task.source?.coordination?.assignments?.length || getKernel().hasChildren(task.id)));
  const statusTextFor = (task, text) => String(text || `${room.getAgent(task.agentId)?.name || task.agentId}正在执行任务。`).trim();
  const writeOwnerStatus = async (task, text, { failure = false, important = false } = {}) => {
    const root = rootTaskOf(task);
    if (!root) return null;
    const owner = getKernel().get(root.id) || root;
    const notice = owner.progress?.findLast(item => item.phase === 'group-notice');
    const status = statusTextFor(owner, text);
    // Keep the notice visible while routine task events arrive.
    let publicText = status;
    if (notice && !(failure || important)) publicText = notice.text;
    else if (notice && !status.includes(notice.text)) publicText = `${notice.text}\n\n${status}`;
    const sourceMessage = owner.source?.messageId ? room.getMessage(owner.source.messageId) : null;
    return (await room.addMessageWithStatus({
      type: 'agent', authorId: owner.agentId, authorName: room.getAgent(owner.agentId)?.name,
      agentId: owner.agentId, workId: owner.id, itemId: 'public-status', phase: 'commentary',
      replyTo: sourceMessage ? { id: sourceMessage.id } : null, preserveText: true,
      text: publicText, failure, replaceExisting: true,
    })).message;
  };
  const delegationSource = source => {
    const value = { ...source.source, roomId, agentId: source.agentId,
      actor: { id: source.agentId, name: room.getAgent(source.agentId)?.name || source.agentId } };
    delete value.coordination;
    return value;
  };
  const publishCoordinationIfReady = async source => {
    const plan = coordinationFor(source);
    if (!plan?.assignments?.length || !room.getMessage(source.source?.messageId)) return;
    const assigned = new Set(getKernel().children(source.id).map(child => child.agentId));
    if (plan.assignments.every(assignment => assigned.has(assignment.agentId))) {
      return writeOwnerStatus(source,
        `正在执行：${plan.assignments.map(item => item.agentName).join('、')}。完成后由${plan.receptionName}统一交付。`);
    }
  };
  const coordinationInstructions = task => {
    const plan = task.source?.coordination;
    if (!plan || task.parentTaskId || task.resultOf
      || ['continuation', 'delegation', 'followup'].includes(task.kind)) return '';
    if (plan.reason === 'clarification') {
      return `用户要求多人协作，但当前消息没有明确实际工作内容或岗位，不能自行固定员工分工，也不能自己包办。请在群内用一条简短消息询问需要哪些具体工作、由哪些岗位负责；不要创建员工任务，不要假装已经分工。用户说明具体工作后，再按实际能力创建任务。`;
    }
    if (!plan.assignments?.length) return '';
    return `本次消息已识别为明确多人协作或跨岗位任务。你必须使用 negus_handoffs.delegate_task 逐项创建下列员工任务，不能让其他员工只停留在文字提及，也不能自己代替他们执行：${JSON.stringify(plan.assignments.map(({ agentId, agentName, focus, requestId, title, instructions }) => ({ agentId, agentName, focus, requestId, title, instructions })))}。每个 requestId 只调用一次，notifySource 使用 false，不要扩大到未列出的员工。群聊过程、子任务结果和最终交付由系统按任务来源统一处理；你的回复不要向群聊重复分工、过程或提前宣称完成。`;
  };
  const scheduleOwnerFinalization = async taskId => {
    if (closing()) return;
    const changed = getKernel().get(taskId);
    const root = rootTaskOf(changed);
    if (!root || !isDelegatedOwner(root) || finalizingOwners.has(root.id)) return;
    finalizingOwners.add(root.id);
    try {
      const currentRoot = getKernel().get(root.id);
      const descendants = getKernel().descendants([root.id]);
      const pending = descendants.filter(task => !terminalStates.has(task.state));
      if (pending.length) {
        await writeOwnerStatus(currentRoot, `正在执行 ${descendants.length - pending.length}/${descendants.length} 项，等待其余任务结束。`);
        return;
      }
      const blocked = descendants.find(task => ['failed', 'interrupted'].includes(task.state));
      if (blocked) {
        await writeOwnerStatus(currentRoot,
          `${room.getAgent(blocked.agentId)?.name || blocked.agentId}${blocked.state === 'interrupted' ? '已停止' : '执行失败'}：${blocked.error || '没有返回可用结果'}`,
          { failure: true });
        return;
      }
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
      await writeOwnerStatus(currentRoot, '子任务和复验已结束，负责人正在整理最终交付。');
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
    await publishCoordinationIfReady(current);
    if (missing.length) log({ event: 'coordination_delegation_fallback', taskId: task.id,
      agentIds: missing.map(assignment => assignment.agentId) });
    return missing;
  };
  return { coordinationFor, rootTaskOf, isDelegatedOwner, writeOwnerStatus, delegationSource, publishCoordinationIfReady,
    scheduleOwnerFinalization, ensureCoordinatedDelegations, coordinationInstructions };
}
