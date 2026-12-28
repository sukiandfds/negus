import { randomUUID } from 'node:crypto';

// Use the same wall clock as native event timestamps and queue receipts.

// Item/turn objects survive both public thread remappings. Never attach
// diagnostic fields (especially the native home) to a protocol message.
const sources = new WeakMap();
export function noteNativeSource({method, params}, home, readLatestTurn) {
  const ref = method === 'turn/completed' ? params?.turn
    : params?.item?.type === 'contextCompaction' ? params.item : null;
  if (ref && typeof ref === 'object') sources.set(ref, {home, thread:params.threadId, at:Date.now(), readLatestTurn});
}

// One diagnostic read per accepted native compaction item. The response
// never enters the protocol stream, even when it reports a terminal turn.
export function scheduleCompactionRead(item, turnId, trace) {
  const source = sources.get(item);
  let cancelled = false;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    trace?.mark('check_trigger');
    let result = 'unavailable';
    try {
      const latest = await source?.readLatestTurn?.(source.thread);
      if (latest?.id && latest.id !== turnId) result = 'different_turn';
      else if (latest?.id === turnId && ['inProgress','completed','failed','interrupted'].includes(latest.status))
        result = latest.status;
    } catch { result = 'read_failed'; }
    if (!cancelled) trace?.mark('check_result', {id:result});
  }, 60_000);
  timer.unref?.();
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

const id = value => typeof value === 'string' && /^[\w.:@-]{1,160}$/.test(value) ? value : '';
const epoch = n => Number.isSafeInteger(n) && n > 0 && n < 1e14 ? (n < 1e11 ? n * 1000 : n) : undefined;
const activity = new Map([
  ['thread/tokenUsage/updated','usage'], ['item/agentMessage/delta','text_delta'],
  ['item/reasoning/summaryTextDelta','reasoning_delta'], ['item/reasoning/textDelta','reasoning_delta'],
  ['thread/compacted','compacted'], ['item/completed','item_done'],
]);

export function compactionTrace(latency, thread, origin) {
  if (!latency || !id(thread)) return;
  let subject;
  try { subject = 'compact/' + thread + '/' + randomUUID(); } catch { return; }
  let source, turn, last, retries = 0, events = 0, sampledAt = 0;
  function mark(stage, fields = {}) {
    try { latency.compaction(subject, stage, fields); } catch { /* diagnostics only */ }
  }
  mark('request', {id:origin === 'auto' ? 'auto' : origin === 'native' ? 'native' : 'manual'});
  return {
    mark,
    observe(method, params, turnId) {
      try {
        if (!id(turnId) || (turn && turn !== turnId)) return;
        const ref = params.item || params.turn;
        const received = sources.get(ref);
        if (!turn) {
          if (params.item?.type !== 'contextCompaction' && method !== 'turn/completed' && method !== 'thread/compacted') return;
          turn = turnId;
          mark('turn', {id:turn});
        }
        if (!source && received) {
          source = received;
          mark('native_thread', {id:id(source.thread)});
        }
        const at = received?.at ?? Date.now();
        if (method === 'item/started') return params.item?.type === 'contextCompaction' && mark('item_start', {at});
        if (method === 'turn/completed' || (method === 'error' && !params.willRetry)) {
          const status = method === 'error' ? 'failed' : params.turn?.status;
          mark('received', {at,status,elapsed:params.turn?.durationMs});
          const start = epoch(params.turn?.startedAt), end = epoch(params.turn?.completedAt);
          if (start) mark('native_start', {at:start});
          if (end) mark('native_end', {at:end,status});
          return;
        }
        const kind = method === 'error' && params.willRetry ? 'retry' : activity.get(method);
        if (!kind || (kind === 'item_done' && params.item?.type !== 'contextCompaction')) return;
        if (kind === 'retry' && ++retries <= 8) mark('retry',{at,id:String(retries)});
        if (!last) mark('first_activity',{at,id:kind});
        last = {at,kind};
        // Event-driven only. Refresh one bounded row during long active turns.
        if (++events <= 12) mark('activity',{at,id:kind + '/' + events});
        if (at - sampledAt >= 10000) {
          sampledAt = at;
          mark('last_activity',{at,eventNo:events,id:kind});
        }
      } catch { /* malformed or unavailable telemetry */ }
    },
    finish(status) {
      mark('exit',{status,eventNo:retries});
      if (last) mark('last_activity',{at:last.at,eventNo:events,id:last.kind});
      try {
        if (source && turn) latency.compactionNative(subject,source.home,id(source.thread),turn);
        else mark('native_unavailable');
      } catch { /* ledger shutdown */ }
    },
  };
}
