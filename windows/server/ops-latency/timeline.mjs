const threshold = 10_000;
const first = (events, stage) => events.find(e => e.stage === stage);
const last = (events, stage) => events.findLast(e => e.stage === stage);
const fromTo = (a, b) => {
  if (!a || !b || a.instance !== b.instance) return null;
  const browser = a.instance.startsWith('browser:');
  const start = browser ? a.clientWall : a.at, end = browser ? b.clientWall : b.at;
  return start != null && end != null && end >= start ? end - start : null;
};

export const stages = new Set([
  'received','queued','queue_ack','dequeued','preparing','dispatch','runtime_started','runtime_ack','steer_unconfirmed','internal_text','attempt_text',
  'mcp_received','mcp_action_start','mcp_action_end','mcp_return','tool_start','tool_end','step_start','question','question_resolved','terminal','push','body_pushed','body_attribution_missing','client_received',
  'client_applied','rendered','background','foreground','disconnected','connected','client_left',
  'delivery_expected','delivery_start','delivery_failed','delivery_complete','history_error','submit_failed','automatic_input_response',
]);
export const presenceStages = new Set(['background','foreground','client_left','connected','disconnected']);
function visibleWait(start, end, presence) {
  let foreground = true, connected = true, previous = start, waited = 0, at = null;
  const advance = until => {
    if (foreground && connected) {
      if (at === null && waited + until - previous >= threshold) at = previous + threshold - waited;
      waited += until - previous;
    }
    previous = until;
  };
  for (const event of presence) {
    if (event.at > end) break;
    advance(Math.max(previous,event.at));
    if (event.stage === 'connected' || event.stage === 'disconnected') connected = event.stage === 'connected';
    else foreground = event.stage === 'foreground';
  }
  advance(end);
  return { at, next:at === null && foreground && connected ? end + threshold - waited : null };
}
const progress = new Set(['dequeued','preparing','dispatch','runtime_started','runtime_ack','internal_text','attempt_text','tool_start','tool_end','step_start','question_resolved','terminal','push']);
export function summarizeLatency(row, events, now, presence = events.filter(e=>presenceStages.has(e.stage))) {
  const received = first(events, 'received');
  const sentAt = received?.at;
  const dispatch = first(events, 'dispatch');
  const terminal = last(events, 'terminal') || last(events, 'submit_failed');
  const seen = first(events, 'rendered');
  const browserBody = seen || first(events,'client_applied') || first(events,'client_received');
  const paintStage = stage => browserBody && events.find(e => e.stage === stage && e.id === browserBody.id && e.page === browserBody.page);
  const text = first(events,'attempt_text') || (['runtime','automatic'].includes(row.origin) ? first(events,'internal_text') : null);
  const bodyPush = text && events.find(e => ['runtime','automatic'].includes(row.origin)
    ? e.stage === 'push' && e.id === text.id
    : e.stage === 'body_pushed' && e.id === text.id);
  const present = [...events].reverse().find(e => ['background','foreground','client_left'].includes(e.stage));
  const network = [...events].reverse().find(e => ['connected','disconnected'].includes(e.stage));
  const estimate = seen && row.page && seen.page === row.page ? seen.elapsed : null;
  const unavailable = ['background','client_left'].includes(present?.stage) ? present.stage
    : network?.stage === 'disconnected' ? 'disconnected' : null;
  const pageConditions = { visibility:present?.stage || (row.page ? 'foreground' : 'unobserved'),
    connection:network?.stage || 'unobserved', execution:row.origin === 'diagnostic' ? 'history_read_error' :
      row.origin === 'automatic' ? 'automatic_response' : row.origin === 'runtime' ? 'input_unattributed' : row.origin };
  const unknown = [];
  const spans = {
    browserPreparationMs: received?.elapsed ?? null,
    serverBeforeQueueMs: fromTo(received, first(events, 'queued')),
    queueReceiptMs: fromTo(first(events,'queued'),first(events,'queue_ack')),
    queueMs: fromTo(first(events, 'queued'), first(events, 'dequeued')),
    dispatchPreparationMs: fromTo(first(events, 'dequeued') || first(events, 'preparing'), dispatch),
    dispatchToRuntimeStartMs: fromTo(dispatch, first(events, 'runtime_started')),
    runtimeStartToInternalTextMs: fromTo(first(events, 'runtime_started'), text),
    internalTextToPushMs: fromTo(text, bodyPush),
    clientReceiveToApplyMs: fromTo(paintStage('client_received'), paintStage('client_applied')),
    clientApplyToRenderMs: fromTo(paintStage('client_applied'), seen),
    sendToVisibleMs: estimate,
  };
  for (const [key, duration] of Object.entries(spans)) if (duration === null) unknown.push(key);
  const tools = events.filter(e => e.stage === 'tool_start' || e.stage === 'tool_end')
    .filter((e, i, all) => all.findIndex(x => x.id === e.id) === i).map(e => {
      const start = events.find(x => x.stage === 'tool_start' && x.id === e.id);
      const end = events.find(x => x.stage === 'tool_end' && x.id === e.id);
      const next = end && events.find(x => ['step_start','tool_start'].includes(x.stage) && x.at >= end.at && x.id !== end.id);
      return { id:e.id, durationMs:fromTo(start,end), nextStepGapMs:fromTo(end,next) };
    });
  const mcp = events.filter(e => e.stage === 'mcp_received').map(event => {
    const time = stage => events.find(e => e.id === event.id && e.stage === stage);
    return { id:event.id, admissionMs:fromTo(event,time('mcp_action_start')),
      actionMs:fromTo(time('mcp_action_start'),time('mcp_action_end')),
      auditAndReplyMs:fromTo(time('mcp_action_end'),time('mcp_return')) };
  });
  const alerts = [];
  const add = (kind, at, resolved, event = '') =>
    alerts.push({ id: [row.operation, kind, event].filter(Boolean).join(':'), kind, at, state:resolved ? 'recovered' : 'open' });
  // Only count time while the sending conversation was visible and connected.
  // A capped presence history cannot establish a foreground wait.
  const stopped = ['failed','interrupted'].includes(terminal?.status);
  const seenAt = estimate != null && received?.elapsed != null
    ? Math.min(seen.at,sentAt + Math.max(0,estimate-received.elapsed)) : seen?.at;
  const wait = row.page && sentAt != null && presence !== null
    ? visibleWait(sentAt,Math.max(sentAt,seenAt ?? (stopped ? terminal.at : now)),presence) : null;
  if (wait?.at != null) add('first_visible_timeout',wait.at,!!seen);
  if (row.page && presence === null) unknown.push('visibility_history');
  const lastProgress = events.findLast(e => progress.has(e.stage)) || received;
  const questions = events.filter(e => e.stage === 'question');
  const delivery = first(events, 'delivery_expected') || first(events, 'delivery_start');
  const failure = last(events, 'delivery_failed');
  const delivered = last(events, 'delivery_complete');
  for (const question of questions) add('question', question.at, !!terminal || events.some(e => e.stage === 'question_resolved' && e.id === question.id && e.at >= question.at), question.id);
  const activeQuestion = alerts.some(a => a.kind === 'question' && a.state === 'open');
  for (const [i, event] of events.entries()) {
    // Before the first visible reply, the 10-second incident already covers
    // the wait. Its timeline still identifies the stalled stage.
    if (row.page && (!seen || event.at < seen.at)) continue;
    if (!progress.has(event.stage) && event !== received) continue;
    if (terminal && event.at >= terminal.at) continue;
    const boundary = events.slice(i + 1).find(e => progress.has(e.stage) || e.stage === 'question' || e === terminal);
    if (event === lastProgress && activeQuestion || boundary?.stage === 'question') continue;
    if ((boundary?.at ?? now) - event.at >= threshold)
      add('stage_stalled', event.at + threshold, !!boundary, `${event.stage}:${event.id || ''}:${event.at}`);
  }
  if (terminal && terminal.status !== 'completed') add('execution_exception', terminal.at, false);
  const deliveryDue = failure?.at ?? (delivery && terminal?.status === 'completed' && delivery.at + threshold);
  if (deliveryDue && (delivered?.at ?? now) >= deliveryDue) add('delivery_missing', deliveryDue, !!delivered);
  if (!seen) unknown.push('render_receipt');
  if (first(events,'steer_unconfirmed') && !first(events,'runtime_ack') && !first(events,'submit_failed')) unknown.push('steer_acceptance');
  if (events.some(e=>e.stage==='body_attribution_missing')) unknown.push('reply_attempt');
  const future = alerts.map(a => a.at).filter(time => time > now);
  if (!seen && !stopped && wait?.next > now) future.push(wait.next);
  if (lastProgress && !terminal && !activeQuestion && (!row.page || seen) && lastProgress.at + threshold > now)
    future.push(lastProgress.at + threshold);
  if (delivery && !delivered && delivery.at + threshold > now) future.push(delivery.at + threshold);
  return {
    nextCheckAt:future.length ? Math.min(...future) : null,
    foregroundTimeout:wait?.at != null,
    spans, tools, mcp, unknown, pageConditions, alerts:alerts.filter(a => a.at <= now),
    pageState: seen ? 'rendered' : row.origin === 'diagnostic' ? 'history_read_error' : row.origin === 'automatic' ? 'automatic_response' : unavailable || (row.page ? 'awaiting_receipt' : 'no_sending_browser'),
    clock: { serverToBrowserMs:null, basis:'same_instance_only',
      serverInstances:[...new Set(events.filter(e => !e.instance.startsWith('browser:')).map(e => e.instance))],
      browserWallVsServerReceiptMs: received?.clientWall ? received.at - received.clientWall : null },  terminal:terminal?.status,
  };
}
