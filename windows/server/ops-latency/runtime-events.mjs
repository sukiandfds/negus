import { waitingPhaseFor } from '../execution/protocol.mjs';
import { itemKey } from '../execution/state.mjs';

const tools = new Set(['commandExecution','fileChange','mcpToolCall','dynamicToolCall','webSearch','collabAgentToolCall','imageView','imageGeneration','toolCall']);
const steps = new Set([...tools,'reasoning','plan','agentMessage']);
const seenLimit = 4096;
const safe = value => /^[\w.:@-]{1,240}$/.test(value) ? value : '';

export function latencyRuntimeEvents(ledger, identity = () => ({})) {
  const firstText = new Set();
  const mark = (thread, turn, stage, fields) => ledger.turn(thread, turn, stage, fields);
  function observe(method, params, thread, turn, at) {
    if (!turn) return;
    ledger.associate?.(thread,turn,method,params,at);
    if (method === 'turn/started') {
      ledger.runtimeStart(thread,turn,{...identity(thread),automatic:params.latencyAutomatic===true},at);
      return mark(thread,turn,'runtime_started',{at});
    }
    if (method === 'turn/completed') {
      firstText.delete(itemKey(thread,turn));
      return mark(thread,turn,'terminal',{at,status:params.turn?.status || 'completed'});
    }
    if (method === 'error' && !params.willRetry) return mark(thread,turn,'terminal',{at,status:'failed'});
    if (method === 'mcpServer/elicitation/request' && params.latencyAutomaticResponse === true) {
      const id = safe(String(params.latencyRequestId ?? ''));
      if (id) mark(thread,turn,'automatic_input_response',{id,at});
    }
    if (method === 'question/expired') {
      const id = safe(String(params.requestId ?? ''));
      if (id) mark(thread,turn,'question_resolved',{id,at});
      return;
    }
    if (waitingPhaseFor(method) === 'waitingOnUserInput' && params.isBlocking !== false
      && Array.isArray(params.questions) && params.questions.some(q => q?.id && q.question)) {
      const id = safe(String(params.latencyRequestId ?? params.requestId ?? params.itemId ?? ''));
      if (id) mark(thread,turn,'question',{id,at});
    }
    const item = params.item;
    const id = safe(String(item?.id || params.itemId || ''));
    if (id && method === 'item/started') {
      if (steps.has(item?.type)) mark(thread,turn,'step_start',{id,at});
      if (tools.has(item?.type)) mark(thread,turn,'tool_start',{id,at});
    }
    if (id && method === 'item/completed' && tools.has(item?.type)) mark(thread,turn,'tool_end',{id,at});
    if (method !== 'item/agentMessage/delta' && !(method === 'item/completed' && item?.type === 'agentMessage')) return;
    const key = itemKey(thread,turn);
    if (firstText.has(key) || !String(params.delta || params.text || item?.text || '').trim()) return;
    if (firstText.size >= seenLimit) firstText.delete(firstText.values().next().value);
    firstText.add(key);
    mark(thread,turn,'internal_text',{id,at});
  }
  return observe;
}
