import { protocolUserSubmission } from '../conversations/message-identity.mjs';

const key = (...parts) => JSON.stringify(parts);
const cap = 4096;
function remember(map,k,v) {
  if (map.size >= cap && !map.has(k)) map.delete(map.keys().next().value);
  map.set(k,v);
}
const validBody = (id) => typeof id === 'string' && /^[\w.:@-]{1,240}$/.test(id);

export function correlateLatency(ledger) {
  const inputs = new Map(), turns = new Map(), bodies = new Map(), textObserved = new Set();
  const submission = (thread,id) => inputs.get(key(thread,id));
  const newTurn = () => ({accepted:null,waiting:new Set(),nativeInputs:new Set(),seenInput:false,ambiguous:false});
  function associate(thread,turn,method,params,at) {
    if (!turn || !thread) return;
    const t = key(thread,turn);
    let state = turns.get(t);
    if (!state) {
      state = newTurn();
      remember(turns,t,state);
    }
    if (method === 'item/started' || method === 'item/completed') {
      const id = protocolUserSubmission(params.item);
      if (id) {
        const nativeId = params.item.id;
        if (!validBody(nativeId)) { state.ambiguous = true; return; }
        if (state.nativeInputs.has(nativeId)) return;
        if (state.nativeInputs.size >= 64) { state.ambiguous = true; return; }
        state.nativeInputs.add(nativeId);
        const entry = submission(thread,id);
        if (entry?.accepted) return;
        state.seenInput = true;
        state.accepted = entry || null;
        if (entry) entry.accepted = true;
        state.waiting.delete(id);
        if (entry?.submission) state.waiting.delete(entry.submission);
      }
    }
    const item = params.item;
    if (item?.type !== 'agentMessage' && method !== 'item/agentMessage/delta') return;
    const id = item?.id || params.itemId;
    if (!validBody(id)) return;
    const k = key(thread,turn,id);
    if (!bodies.has(k)) {
      // Only a native acceptance can attach a body. Once the item is seen, a
      // later steering request or late acknowledgement cannot change its owner.
      const owner = state.seenInput && !state.waiting.size && !state.ambiguous ? state.accepted : null;
      remember(bodies,k,owner || null);
    }
    const owner = bodies.get(k);
    if (!textObserved.has(k) && String(params.delta || params.text || item?.text || '').trim()) {
      if (textObserved.size >= cap) textObserved.delete(textObserved.values().next().value);
      textObserved.add(k);
      if (owner) ledger.stage(owner.id,'attempt_text',{id,at});
    }
  }
  return {
    ...ledger,
    begin(input) {
      const k = key(input.thread,input.submission);
      if (input.ensure && inputs.has(k)) return inputs.get(k).id;
      const id = ledger.begin(input);
      if (id) remember(inputs,k,{ id, submission:input.submission, browserAttempt:input.browser?.attempt, accepted:false });
      return id;
    },
    queueEnter(thread,id,metadata,browser,at) {
      const existing = submission(thread,id);
      if (existing) { ledger.markOperation(thread,id,'queued',at); return existing.id; }
      const trace = ledger.begin({ thread, submission:id, ...metadata, browser,at });
      if (trace) {
        remember(inputs,key(thread,id),{ id:trace, submission:id, browserAttempt:browser?.attempt, accepted:false });
        ledger.stage(trace,'queued',{at});
      }
      return trace;
    },
    queueDispatch(thread,id,dispatch,at) {
      const owner = submission(thread,id);
      if (owner) remember(inputs,key(thread,dispatch),owner);
      ledger.queueDispatch(thread,id,dispatch,at);
    },
    noteSteer(thread,turn,id) {
      const t = key(thread,turn);
      let state = turns.get(t);
      if (!state) { state = newTurn(); remember(turns,t,state); }
      if (state.waiting.size >= 32) state.ambiguous = true;
      else state.waiting.add(id);
    },
    resolveSteer(thread,turn,id,accepted) {
      const state = turns.get(key(thread,turn));
      if (!state?.waiting.delete(id) || !accepted) return;
      const entry = submission(thread,id);
      if (!entry || entry.accepted) return;
      state.seenInput = true;
      state.accepted = entry;
      entry.accepted = true;
    },
    associate,
    body(thread,turn,item,eventNo,at) {
      const owner = bodies.get(key(thread,turn,item));
      ledger.publishBody(thread,turn,item,owner?.id,eventNo,at);
      return owner ? { attempt:owner.id, browserAttempt:owner.browserAttempt } : undefined;
    },
  };
}
