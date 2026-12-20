import { turnOutcomes as terminalStates } from '../execution/protocol.mjs';

export const maxReconciliationFailures = 3;
export const pendingDelivery = taskId => ({ id: `result:${taskId}`, taskId, state: 'pending', attempts: 0 });
export const hasRecoveryEvidence = task => Boolean(task.runtime?.threadId && task.runtime?.turnId);

export const reconcileState = task => {
  if (task.state !== 'needs-reconciliation') return;
  task.state = hasRecoveryEvidence(task) ? 'recovering' : 'interrupted';
  if (task.state === 'interrupted') task.error = '恢复核对缺少可验证的原执行编号';
};

// Persist the recovery decision before accepting new messages. Recovery is
// observation-only: no execution is retried and no timestamps are refreshed.
export function recoverTasks(data, currentTime, recoverDelivery) {
  const recoveredTasks = new Map(data.tasks.map(task => [task.id, task]));
  const sent = new Set(data.deliveries.map(delivery => delivery.taskId));
  for (const task of data.tasks) {
    if (terminalStates.has(task.state)) continue;
    // Dot jobs only compute a draft from an immutable input. No external side effect occurs here.
    // Continue the same job; a stopped job stays stopped and a completed draft stays completed.
    if (task.kind === 'dot' && !task.cancelRequested && ['queued', 'starting', 'running'].includes(task.state)) {
      task.state = 'queued';
      continue;
    }
    if (task.state === 'paused' && task.resume && (task.resume.verificationPending || task.resume.job === data.releaseHold)) continue;
    // A claimed continuation may exit before the durable turn/start intent. Never replay after that intent.
    if (task.state === 'starting' && task.resume && !task.cancelRequested && task.runtime.starting === false)
      task.state = 'queued';
    if (task.state === 'queued' && (data.releaseHold || task.resume)) continue;
    const lastActivity = Date.parse(task.updatedAt || task.createdAt);
    const exhausted = task.reconciliationFailures >= maxReconciliationFailures;
    const verifiable = !exhausted && hasRecoveryEvidence(task)
      && Number.isFinite(lastActivity) && currentTime - lastActivity <= 30 * 60 * 1000;
    task.state = verifiable ? 'recovering' : 'interrupted';
    if (task.source?.kind === 'assistant' && !verifiable && !sent.has(task.id))
      data.deliveries.push(pendingDelivery(task.id));
    if (!verifiable && !exhausted) {
      if (!task.cancelRequested) task.interruptionReason = 'serviceRestart';
      task.error = task.runtime?.threadId && task.runtime?.turnId
        ? '服务重启时任务已超过 30 分钟没有活动'
        : '服务重启时没有可核对的运行证据';
    }
  }
  for (const delivery of data.deliveries) {
    if (delivery.state === 'delivering') delivery.state = 'pending';
    else if (delivery.state === 'failed') {
      const task = recoveredTasks.get(delivery.taskId);
      const parent = recoveredTasks.get(task?.assistantFollowup?.sourceTaskId || task?.parentTaskId);
      if (recoverDelivery(delivery, task, parent)) delivery.state = 'pending';
    }
  }
}
