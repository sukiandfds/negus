import { publicUserInputRequest } from './protocol.mjs';

// Kept on the in-process event across thread ID remapping. Never serialized.
export const nativeInput = Symbol.for('negus.nativeInput');

export function inputQuestions({ broadcast, status, publish, observeLatency }) {
  const pending = new Map();
  const timeoutMs = 30_000;
  const get = id => pending.get(id)?.request;
  function finish(entry, reason) {
    if (!entry || pending.get(entry.request.threadId) !== entry) return;
    const { threadId, turnId, requestId } = entry.request;
    clearTimeout(entry.timer);
    pending.delete(threadId);
    entry.native?.discard?.();
    broadcast(threadId, { type:'user_input_resolved', threadId, turnId, requestId, reason });
  }
  function transition(id, next) {
    const entry = pending.get(id);
    if (!entry) return;
    if (next.phase === 'submitted' || next.interruptionReason === 'userStop'
        || (next.turnId && next.turnId !== entry.request.turnId)
        || (!next.active && (entry.sync || next.phase !== 'completed'))) finish(entry, 'closed');
  }
  function expire(entry) {
    const { threadId, turnId, requestId } = entry.request;
    if (pending.get(threadId) !== entry || entry.busy) return;
    const current = status(threadId);
    if (entry.sync && current?.active && current.turnId === turnId && !current.interruptionReason
        && entry.native) {
      try {
        entry.native.answer({});
      } catch {
        return finish(entry, 'disconnected');
      }
      if (current.phase === 'waitingOnUserInput')
        publish(threadId, {phase:'working', label:'Codex 正在继续处理', turnId});
      observeLatency?.('question/expired', {requestId}, threadId, turnId);
    }
    finish(entry, 'expired');
  }
  function touch(request) {
    const entry = pending.get(request.threadId);
    if (!entry || entry.request !== request || entry.busy || request.required) return false;
    clearTimeout(entry.timer);
    request.expiresAt = Date.now() + timeoutMs;
    entry.timer = setTimeout(() => expire(entry), timeoutMs);
    entry.timer.unref?.();
    return true;
  }
  function open(message) {
    const request = publicUserInputRequest(message);
    if (!request) return;
    const {threadId, turnId, requestId} = request;
    const current = status(threadId);
    if (current?.interruptionReason === 'userStop' || current?.turnId && current.turnId !== turnId) return;
    const previous = pending.get(threadId);
    if (previous?.request.requestId === requestId && previous.request.turnId === turnId) return;
    const sync = message.method === 'item/tool/requestUserInput';
    if (previous?.sync && !sync) return;
    finish(previous, 'replaced');
    const entry = {request, sync, native:message[nativeInput]};
    pending.set(threadId, entry);
    if (entry.native) entry.native.cancel = () => finish(entry, 'closed');
    if (turnId && (!sync || entry.native)) touch(request);
    broadcast(threadId, {type:'user_input_requested', threadId, request});
  }
  async function answer(request, submit) {
    const entry = pending.get(request.threadId);
    if (entry?.request !== request || entry.busy)
      throw Object.assign(new Error('该问题已提交或已结束，请查看原对话'), {statusCode:409});
    entry.busy = true;
    clearTimeout(entry.timer);
    try {
      const result = await submit(entry.sync, entry.native);
      finish(entry, 'answered');
      return result;
    } catch(error) {
      entry.busy = false;
      touch(request);
      throw error;
    }
  }
  return {open, get, transition, touch, answer,
    dismissAsync(id) { if (!pending.get(id)?.sync) finish(pending.get(id), 'message'); },
    close() { for (const entry of pending.values()) finish(entry, 'closed'); }};
}
