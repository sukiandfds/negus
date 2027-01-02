import { systemSender } from '../execution/message-sender.mjs';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { noticeDirectory } from './progress-notice.mjs';
import { outputKind } from './model-output.mjs';
import { steerTurn } from './protocol.mjs';

const interval = 300_000;
export function createProgressWatch({client, requests, now = Date.now}) {
  const turns = new Map();
  let timer;
  function stop(thread, turn) {
    if (!turn || turns.get(thread)?.turn === turn) turns.delete(thread);
    if (!turns.size) { clearInterval(timer); timer = null; }
  }
  function observe({method, id, params:p}) {
    if (method === 'serverRequest/resolved') {
      for (const s of turns.values()) {
        if (s.waiting && s.waitId === p?.requestId) {
          s.waiting = false;
          s.status = now();
        }
      }
      return;
    }
    if (!p?.threadId) return;
    const thread = p.threadId, turn = p.turnId || p.turn?.id || p.item?.turnId;
    const s = turns.get(thread);
    if (method === 'turn/started' && turn && s?.turn !== turn) {
      const start = now();
      turns.set(thread,{thread,turn,start,status:start,reply:null,tools:new Map(),events:[]});
      timer ??= setInterval(check,1000).unref();
      return;
    }
    if (!s || turn !== s.turn) return;
    if (method === 'item/tool/requestUserInput' && p.isBlocking !== false) { s.waiting = true; s.waitId = id; }
    if (method === 'turn/completed' || (method === 'error' && p.willRetry === false)) return stop(thread,turn);
    const kind = outputKind(method,p);
    const tool = kind === 'action' ? p.item.type : null;
    if (!kind && !(method === 'turn/plan/updated' || (method === 'item/commandExecution/outputDelta' && p.delta))) return;
    if (method === 'turn/plan/updated') {
      const phases = JSON.stringify(p.plan?.map(step => step.status));
      if (s.plan === phases) return;
      s.plan = phases;
    }
    const at = now();
    if (kind === 'reply') s.reply = at;
    else {
      s.status = at;
      if (tool && method === 'item/started') s.tools.set(p.item.id,{tool,at});
      if (tool && method === 'item/completed') s.tools.delete(p.item.id);
    }
    if (Math.min(s.status,s.reply ?? s.start) > at-interval) s.sent = false;
    const last = s.events.at(-1);
    if (!tool && last?.method === method) last.at = at;
    else s.events.push({at,method,tool});
    if (s.events.length>24) s.events.shift();
  }
  async function notify(s,at) {
    s.sent = true;
    const id = randomUUID(), file = path.join(noticeDirectory(),id+'.jsonl');
    const log = data => appendFileSync(file,JSON.stringify(data)+'\n',{mode:0o600});
    const {tools,plan,waitId,...state} = s;
    mkdirSync(noticeDirectory(),{recursive:true,mode:0o700});
    log({...state,at,statusWaitMs:at-s.status,replyWaitMs:at-(s.reply ?? s.start),
      tools:[...tools.values()].map(t=>({...t,waitMs:at-t.at})),requests:requests(s.thread,at),result:'sending'});
    try {
      await steerTurn(client,{messageSender:systemSender("progress"),threadId:s.thread,clientUserMessageId:'progress:'+id,
        input:[{type:'text',text:'【系统提示】已连续 5 分钟没有状态更新或新回复。请简短说明当前进度、卡点和下一步，继续原任务。',text_elements:[]}]},s.turn);
    } catch (error) {
      log({at:now(),result:error.nativeRejectedMethod?'rejected':'unconfirmed'});
      return;
    }
    log({at:now(),result:'accepted'});
  }
  function check() {
    const at = now();
    for (const s of turns.values()) {
      if (!s.waiting && !s.sent && at-Math.min(s.status,s.reply ?? s.start)>=interval)
        void notify(s,at).catch(()=>console.warn('进度追问诊断写入失败'));
    }
  }
  return {observe,stop,check,clear(){turns.clear();stop();}};
}
