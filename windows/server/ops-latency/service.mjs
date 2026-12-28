import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { latencyNow } from './clock.mjs';

const unavailable = () => Object.assign(Error('运行记录繁忙，请稍后重试'),{statusCode:503,publicWorkError:true});

export function createLatencyService({root, capacity = 4096, onIncidentChange = () => {}}) {
  const worker = new Worker(new URL('./worker.mjs',import.meta.url),{workerData:{root,capacity}});
  const pending = [];
  const queries = [];
  const closed = Promise.withResolvers();
  let dropped = 0, id = 0, timer, current, stopping = false, failed = false;

  function schedule() {
    if (!current && !timer && !failed) {
      timer = setTimeout(() => { timer = undefined; pump(); },25);
      timer.unref();
    }
  }
  function pump() {
    if (current || failed) return;
    if (!pending.length && !queries.length && !dropped && !stopping) return;
    const commands = pending.splice(0,256);
    const q = queries.shift();
    const close = stopping && !q && !pending.length;
    current = { id:++id,q };
    const losses = dropped;
    dropped = 0;
    worker.postMessage({ id,commands,losses,query:q?.args,close });
  }
  function error(error) {
    if (failed) return;
    failed = true;
    clearTimeout(timer);
    console.warn('[assistant-latency] worker:',error?.code || 'stopped');
    current?.q?.reject(unavailable());
    for (const q of queries.splice(0)) q.reject(unavailable());
    pending.length = 0;
    closed.resolve();
  }
  worker.on('message', message => {
    if (message.changed) { if (!stopping) onIncidentChange(); return; }
    if (current?.id !== message.id) return;
    const q = current.q;
    current = undefined;
    if (message.error) {
      if (q) q.reject(Object.assign(Error(message.error.message),message.error));
      else console.warn('[assistant-latency] batch:',message.error.code || 'failed');
    } else if (q) q.resolve({ ...message.result, pending:pending.length > 0 || message.result?.pending === true });
    if (message.closed) { closed.resolve(); return; }
    pump();
  });
  worker.on('error',error);
  worker.on('exit',code => { if (!stopping || code) error(); else closed.resolve(); });
  function write(name,...args) {
    if (stopping || failed) return;
    const stage = name === 'stage' || name === 'turn' ? args[name === 'stage' ? 1 : 2] : '';
    const critical = ['begin','bind','bindOperation','receipt','publishBody'].includes(name)
      || ['terminal','submit_failed','delivery_expected','delivery_failed','delivery_complete','question','question_resolved'].includes(stage);
    if (pending.length >= (critical ? capacity : capacity-Math.max(1,Math.floor(capacity/8)))) dropped++;
    else pending.push([name,args]);
    schedule();
  }
  const methods = Object.fromEntries(['bind','bindOperation']
    .map(name=>[name,(...args)=>write(name,...args)]));
  return {
    ...methods,
    compaction: (subject,stage,fields) => write('compaction',subject,stage,{...fields,at:fields?.at ?? Date.now()}),
    compactionNative: (...args) => write('compactionNative',...args),
    stage: (id,stage,fields) => write('stage',id,stage,{...fields,at:fields?.at ?? latencyNow()}),
    turn: (thread,turn,stage,fields) => write('turn',thread,turn,stage,{...fields,at:fields?.at ?? latencyNow()}),
    runtimeStart: (thread,turn,identity,at = latencyNow()) => write('runtimeStart',thread,turn,identity,at),
    markOperation: (thread,submission,stage,at = latencyNow()) => write('markOperation',thread,submission,stage,at),
    queueDispatch: (thread,submission,dispatch,at = latencyNow()) => write('queueDispatch',thread,submission,dispatch,at),
    publishBody: (thread,turn,item,attempt,eventNo,at = latencyNow()) => write('publishBody',thread,turn,item,attempt,eventNo,at),
    now:latencyNow,
    begin(input) {
      const attemptId = randomUUID();
      write('begin',{...input,attemptId,at:input.at ?? latencyNow()});
      return attemptId;
    },
    receipt(rows) {
      if (!Array.isArray(rows) || rows.length > 32) return;
      const keys = ['page','thread','turn','id','eventNo','name','clock','wall','elapsed','attempt','browserAttempt'];
      write('receipt',rows.filter(row=>row && typeof row === 'object').map(row=>
        Object.fromEntries(keys.filter(key=>typeof row[key] === 'number' || typeof row[key] === 'string' && row[key].length <= 240)
          .map(key=>[key,row[key]]))),latencyNow());
    },
    query(...args) {
      if (failed || stopping || queries.length >= 32) return Promise.reject(unavailable());
      return new Promise((resolve,reject)=>{ queries.push({ args,resolve,reject }); schedule(); });
    },
    async close() {
      if (failed) return;
      stopping = true;
      clearTimeout(timer);
      timer = undefined;
      pump();
      await closed.promise;
    },
  };
}
