import { pendingFollowup } from '../tasks/task-kernel.mjs';
import { containsSubmittedInput } from '../conversations/message-identity.mjs';

export function startFollowupRecovery({ kernel, queue, clientFor, room, log, onMessage }) {
  let recovery;
  const recoveryAttempts = new Map();
  const warn = (target, input, text) => {
    if (recoveryAttempts.get(input.submissionId) < 3) return;
    return room.addMessage({
      type: 'system', authorId: 'system', authorName: '系统', agentId: target.agentId,
      workId: `followup-unconfirmed:${input.submissionId}`, failure: true, text,
      replyTo: target.source?.messageId ? { id: target.source.messageId } : null,
    });
  };
  const scan = async () => {
    for (const target of kernel.pendingFollowups()) {
      const unresolved = target.inputs.filter(input => pendingFollowup(input)
        && !queue?.list?.(target.runtime.threadId).some(item => item.submissionId === input.submissionId && item.state !== 'failed')
        && (recoveryAttempts.get(input.submissionId) || 0) < 3
        && !kernel.hasFollowup(input.submissionId));
      if (!unresolved.length) continue;
      for (const input of unresolved) recoveryAttempts.set(input.submissionId, (recoveryAttempts.get(input.submissionId) || 0) + 1);
      try {
        const client = await clientFor({ modelProviderId: target.runtime.modelProviderId, model: '' });
        const history = await client.request('thread/read', { threadId: target.runtime.threadId, includeTurns: true });
        for (const input of unresolved) {
          const matches = (history.thread?.turns || []).filter(turn => containsSubmittedInput(turn.items, input.submissionId));
          if (matches.length === 1) {
            await onMessage({ method: 'turn/completed', params: { threadId: target.runtime.threadId, turn: matches[0] } });
            const failed = queue?.list?.(target.runtime.threadId).find(item => item.submissionId === input.submissionId && item.state === 'failed');
            const recorded = kernel.get(target.id)?.inputs?.find(item => item.requestId === input.requestId)?.turnId
              || kernel.hasFollowup(input.submissionId);
            if (recorded && failed && queue?.remove) await queue.remove(target.runtime.threadId, failed.id);
          }
          else if (matches.length > 1) log({ event: 'followup_reconciliation_ambiguous', taskId: target.id });
          if (matches.length !== 1) await warn(target, input, '后台续派尚无法确认是否送达，请核对任务对话后再重试。');
        }
      } catch {
        log({ event: 'followup_reconciliation_failed', taskId: target.id });
        for (const input of unresolved) await warn(target, input, '后台续派状态核对失败，请核对任务对话后再重试。');
      }
    }
  };
  const run = () => {
    recovery ??= scan().catch(error => log({ event: 'followup_scan_failed', error: error.message }))
      .finally(() => { recovery = null; });
  };
  const timer = setInterval(run, 15000);
  timer.unref();
  run();
  return async () => {
    clearInterval(timer);
    await recovery;
  };
}
