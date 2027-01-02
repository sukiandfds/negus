// No UI/runtime dependency: channels supply their existing mention parser and selector.
export async function routeMessage({ text = '', members = [], explicitIds = [], requestedIds = [],
  select, context = [], log = () => {}, replyAgentId = '' }) {
  const allowed = new Set(members.map(member => member.id));
  const valid = ids => [...new Set(Array.isArray(ids) ? ids : [])].filter(id => allowed.has(id));
  const explicit = valid(explicitIds);
  const replied = valid([replyAgentId]);
  const requested = valid(requestedIds);
  if (!members.length) throw Object.assign(new Error('当前对话没有可接待的员工'), { statusCode: 409 });
  let selectedIds = [];
  let intent = 'answer';
  let control = 'none';
  let selection = null;
  let selectorReason = select ? 'selector-failed' : 'selector-unavailable';
  try {
    const selected = await select?.({ text, members, context });
    selectedIds = valid(Array.isArray(selected) ? selected
      : typeof selected === 'string' ? [selected] : selected?.agentIds);
    if (selected && typeof selected === 'object') {
      intent = ['answer', 'progress', 'control', 'read_only'].includes(selected.intent) ? selected.intent : 'answer';
      control = ['hold_goal', 'clear_hold'].includes(selected.control) ? selected.control : 'none';
      selection = selected.selection || null;
    }
    selectorReason = selectedIds.length ? 'selected' : 'selector-failed';
    if (!selectedIds.length) log({ event: 'routing_fallback', reason: 'invalid-selection' });
  } catch {
    // Provider errors can contain credentials or prompts; the provider logger owns those diagnostics.
    log({ event: 'routing_fallback', reason: 'selector-failed' });
  }
  const classification = { intent, control, ...(selection ? { selection } : {}) };
  if (explicit.length) return { agentIds: explicit, reason: 'explicit', ...classification };
  if (replied.length) return { agentIds: replied, reason: 'reply', ...classification };
  if (requested.length) return { agentIds: requested, reason: 'requested', ...classification };
  if (selectedIds.length) return { agentIds: selectedIds, reason: 'selected', ...classification };
  return { agentIds: [], reason: selectorReason, ...classification };
}
