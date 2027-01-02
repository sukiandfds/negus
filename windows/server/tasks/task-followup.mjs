import { actorSender } from '../execution/message-sender.mjs';
import { containsSubmittedInput } from "../conversations/message-identity.mjs";
import { createHash } from 'node:crypto';

export async function followupTask({ kernel, source, target, input, queue, execution, clientFor, providerForThread, actor, sourceOrigin, attachments = [] }) {
  if (!target?.runtime.threadId || target.kind === 'external' || !input.requestId || !input.instructions?.trim())
    throw Object.assign(Error('请指定已有执行对话的任务和追加内容'), { statusCode: 400 });
  if (target.id === source.id || target.runtime.threadId === source.runtime.threadId)
    throw Object.assign(Error('续派目标与当前执行相同'), { statusCode: 409 });
  const threadId = target.runtime.threadId;
  const attachmentIds = attachments.map(file => file.id);
  const submissionId = `handoff:${createHash('sha256').update(`${target.id}:${input.requestId}`).digest('hex').slice(0, 32)}`;
  const prior = target.inputs?.find(item => item.requestId === input.requestId);
  if (prior) {
    if (prior.cancelled) throw Object.assign(Error('该续派已停止'), { statusCode: 409 });
    if (prior.text !== input.instructions) throw Object.assign(Error('交接标识已用于其他内容'), { statusCode: 409 });
    if (JSON.stringify(prior.attachmentIds || []) !== JSON.stringify(attachmentIds)) throw Object.assign(Error('交接标识已用于其他附件'), { statusCode: 409 });
    const pending = queue.list(threadId).find(item => item.submissionId === submissionId);
    if (prior.accepted && !pending) {
      const client = await clientFor({ modelProviderId: target.runtime.modelProviderId || await providerForThread(threadId) });
      const history = await client.request('thread/read', { threadId, includeTurns: true });
      const confirmed = history.thread?.turns?.some(turn => containsSubmittedInput(turn.items, submissionId));
      return { taskId: target.id, threadId, submissionId, status: confirmed ? 'confirmed' : 'needs-reconciliation' };
    }
    if (pending && !pending.held) return { taskId: target.id, threadId, submissionId, status: pending.state };
  }
  if (!prior) await kernel.recordInput(target.id, { requestId: input.requestId, submissionId, text: input.instructions, sourceTaskId: source.id, source: sourceOrigin || source.source, actor, attachmentIds });
  const held = await queue.enqueue({ messageSender:actorSender(actor,'handoff'), threadId, submissionId, stableDispatchId: submissionId, text: input.instructions, attachmentIds, attachments, held: true });
  await kernel.acceptInput(target.id, input.requestId);
  let receipt = await queue.release(threadId, held.id);
  const status = execution.getStatus(threadId);
  if (status.active && status.turnId && queue.sendNow) receipt = await queue.sendNow(threadId, receipt.id);
  return { taskId: target.id, threadId, submissionId, status: receipt.state };
}
