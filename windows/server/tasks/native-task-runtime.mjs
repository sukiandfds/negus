import { taskSender } from '../execution/message-sender.mjs';
import { hasModelOutput } from '../execution/model-output.mjs';
import { taskModelSettings, tracksStartup } from './task-startup.mjs';
import { turnCompletion, turnOutcomes as terminal, startTurn, interruptTurn } from "../execution/protocol.mjs";
import { withProjectAccess } from '../execution/execution-policy.mjs';
import { finalModelError, modelFailure } from '../models/model-execution-records.mjs';
const resultFrom = turn => ({ ...turnCompletion(turn, "unknown"),
  ...(turn.error ? { modelError: turn.error } : {}),
  text: (turn.items || []).filter(item => item.type === 'agentMessage' && item.phase !== 'commentary').map(item => item.text || '').join('\n') });

// Store references into native history, never tool arguments, outputs or credentials.
function snapshot(turn, requireKnown = true) {
  if (!Array.isArray(turn?.items)) throw Error('原轮次缺少操作记录');
  const operations = turn.items.filter(item => !['userMessage', 'agentMessage', 'reasoning', 'plan', 'contextCompaction'].includes(item.type))
    .map(({ id, type, status }) => ({ id, type, status }));
  if (requireKnown && !settled(operations))
    throw Error('存在结果待核对的外部操作，保留原执行');
  return { operations, lastItemId: turn.items.at(-1)?.id || '' };
}

const settled = operations => operations.every(item => item.id && ['completed', 'success', 'declined'].includes(item.status));
async function finalCheckpoint(client, threadId, turnId, before, pending = []) {
  const { thread } = await client.request('thread/read', { threadId, includeTurns: true });
  const turn = thread?.turns?.at(-1);
  if (turn?.id !== turnId || turn.status !== 'interrupted') throw Error('原执行未确认暂停');
  const final = snapshot(turn, false);
  // Never discard a receipt if history is still catching up with the event stream.
  const required = new Set([...before.operations.map(item => item.id), ...pending]);
  const missing = [...required].filter(id => !final.operations.some(item => item.id === id));
  const changed = before.operations.some(op => settled([op]) &&
    !final.operations.some(item => item.id === op.id && item.type === op.type && item.status === op.status));
  const incomplete = before.lastItemId && !turn.items.some(item => item.id === before.lastItemId);
  if (changed || incomplete) throw Error('原执行进度或操作记录缺失');
  return { ...final, missing, verificationPending: !!missing.length || !settled(final.operations) };
}

// Shared protocol adapter. resolve supplies the existing provider/client and channel context.
export function createNativeTaskRuntime({ resolve, installationRoot, projectFor, sourceFor = task => task.source,
  onEvent = () => {}, log = () => {}, healthIntervalMs = 10000, modelProviders, latency }) {
  const active = new Map();
  const trace = event => { try { log(event); } catch {} };
  const run = async (task, controls, recovering) => {
    if (recovering && (!task.runtime?.threadId || !task.runtime?.turnId))
      return { status: 'interrupted', text: '', error: '重启恢复缺少可核验的原执行编号' };
    const initial = { taskId: task.id, submissionId: task.source?.messageId || task.id,
      ...taskModelSettings(task) };
    const records = modelProviders?.executionRecords;
    const fail = (error, route = initial, threadId = task.runtime?.threadId, turnId = task.runtime?.turnId) => {
      if (!records || !route.modelProviderId) return;
      const channel = route.billingChannelId ? {} : (modelProviders.channelContext?.(route.modelProviderId) || modelProviders.channelAvailability(route.modelProviderId));
      return records.fail({ ...initial, ...route, ...channel, threadId, turnId }, error).reason;
    };
    const preparingAt = latency?.now();
    let prepared;
    try { prepared = await resolve(task, controls, { recovering }); }
    catch (error) {
      const reason = fail(error);
      if (reason && (modelFailure(error).code !== 'execution_failed' || !error.ambiguous)) error.message = reason;
      throw error;
    }
    if (task.resume && !recovering) {
      prepared.input = [{ type: 'text', text: '发布维护已结束，请从原线程最后进度继续同一任务。先核对进度和外部回执，已完成的操作不要重复，结果不明先查证。', text_elements: [] }];
      prepared.previousTurnIds = [task.resume.turnId];
      prepared.turnOptions = { ...prepared.turnOptions, clientUserMessageId: task.id + '-' + task.resume.turnId };
      delete prepared.startFields;
    }
    const { client, threadId, input, turnOptions = {}, previousTurnIds = [] } = prepared;
    if (!threadId) return recovering && !task.runtime.starting
      ? { status: 'interrupted', text: '', error: '服务在任务启动前退出' }
      : recovering ? { status: 'unknown', error: '尚未确认原任务的会话编号' } : { status: 'failed', error: '无法建立执行会话' };
    const traceId = !recovering && latency?.begin({ thread:threadId, submission:task.id, employee:task.agentId,
      conversation:task.conversationId, at:Date.parse(task.createdAt) || latency.now(), origin:'task' });
    if (traceId) {
      latency.stage(traceId,'queued',{ at:Date.parse(task.createdAt) || latency.now() });
      latency.stage(traceId,'dequeued',{ at: preparingAt });
      latency.stage(traceId,'preparing',{ at:preparingAt });
    }
    let turnId = recovering ? task.runtime.turnId || '' : '';
    // Only the first reply or tool action for this exact turn confirms dispatch.
    let outputSeen = !tracksStartup(task) || Boolean(turnId && task.runtime.outputTurnId === turnId);
    const observeOutput = async (method, params) => {
      if (outputSeen || !turnId || !hasModelOutput(method, params)) return;
      outputSeen = true;
      await controls.checkpoint({ outputTurnId: turnId });
    };
    let startRequested = false;
    const route = prepared.modelExecution || initial;
    const settleModelFailure = result => {
      const { modelError, ...outcome } = result;
      return outcome.status === 'failed' ? { ...outcome, error: fail(modelError || outcome.error, route, threadId, turnId) || outcome.error } : outcome;
    };
    let text = '';
    let ended = false;
    let announcePromise;
    let interrupting = false;
    let releaseInterrupt = false;
    let saved, interruptReceipt;
    const observedTools = new Set();
    const pendingTools = new Set();
    const readLast = async id => {
      const { thread } = await client.request('thread/read', { threadId, includeTurns: true });
      const turn = thread?.turns?.at(-1);
      if (!turn || turn.id !== id) throw Error('原线程的最后轮次已变化，需核对');
      return turn;
    };
    let serial = Promise.resolve();
    let resolveResult;
    const completion = new Promise(resolve => { resolveResult = resolve; });
    const started = () => announcePromise ||= (async () => {
      if (traceId) latency.bind(traceId,turnId);
      await controls.started({ threadId, turnId, ...prepared.startFields?.() });
      await prepared.onStarted?.();
    })();
    const ignored = new Set(recovering ? task.runtime.previousTurnIds || [] : previousTurnIds);
    const earlyErrors = new Map();
    const finish = result => {
      if (ended) return;
      if (traceId && !turnId) latency.stage(traceId,'submit_failed',{status:result.status});
      if (turnId) latency?.turn(threadId,turnId,'terminal',{status:result.status});
      ended = true;
      resolveResult(result);
    };
    const interrupt = async () => {
      if (ended || !turnId || interrupting) return;
      interrupting = true;
      try { await interruptTurn(client, threadId, turnId); }
      catch (error) { interrupting = false; trace({ event: 'native_interrupt_failed', taskId: task.id }); throw error; }
    };
    const queue = operation => {
      serial = serial.then(operation).catch(error => finish({ status: 'unknown', error: error.message }));
    };
    const unsubscribe = client.subscribe(event => {
      const { method, params = {} } = event || {};
      if (ended || params.threadId !== threadId) return;
      const eventTurnId = params.turn?.id || params.turnId;
      const finalError = finalModelError(method, params);
      if (eventTurnId && (ignored.has(eventTurnId) || (turnId && eventTurnId !== turnId))) return;
      // Do not attach unscoped item events to a new run.
      if (!eventTurnId) return;
      if (method === 'turn/completed' && releaseInterrupt && Array.isArray(params.turn?.items)) {
        for (const op of snapshot(params.turn, false).operations) observedTools.add(op.id);
      }
      const item = params.item;
      if (item?.id && /ToolCall|commandExecution|fileChange|imageGeneration/i.test(item.type)) {
        observedTools.add(item.id);
        if (method === 'item/started') pendingTools.add(item.id);
        if (method === 'item/completed') pendingTools.delete(item.id);
      }
      queue(async () => {
        if (ended || (turnId && eventTurnId !== turnId)) return;
        if (!turnId) {
          // Recovery identifies a unique candidate from history, never from an arbitrary arriving event.
          if (!recovering && startRequested && finalError) earlyErrors.set(eventTurnId, params.error);
          if (recovering || !startRequested || method !== 'turn/started') return;
          turnId = eventTurnId;
        }
        if (method === 'turn/started') {
          await started();
          if (controls.signal.aborted) await interrupt();
        }
        if (method === 'item/completed' && params.item?.type === 'agentMessage' && params.item.phase !== 'commentary') text = params.item.text || '';
        const modelError = finalError ? params.error : earlyErrors.get(turnId);
        if (modelError) {
          finish({ status: 'failed', modelError, error: modelError.message || '', text });
          return;
        }
        if (!outputSeen) await observeOutput(method, params);
        await onEvent(task, event);
        if (method === 'turn/completed') {
          const result = resultFrom(params.turn || {});
          if (!terminal.has(result.status)) { finish({ status: 'unknown', error: '运行时返回了未知结束状态' }); return; }
          finish({ ...result, text: result.text || text });
        }
      });
    });
    const check = async () => {
      let value;
      try {
        value = await client.request('thread/read', { threadId, includeTurns: true });
      } catch (error) {
        if (recovering) return { status: 'interrupted', error: '重启后无法核对原执行状态，任务未自动重复启动' };
        throw error;
      }
      const turns = value.thread?.turns || [];
      const candidates = turns.filter(turn => turn.id && (turnId ? turn.id === turnId : !ignored.has(turn.id)));
      if (candidates.length > 1) return { status: 'unknown', error: '发现多次可能的执行，无法确认本次任务结果' };
      const found = candidates[0];
      if (found) await prepared.onHistory?.(found);
      const idle = value.thread?.status?.type === 'idle' || value.thread?.status === 'idle';
      if (recovering && value.thread?.status?.type === 'notLoaded') return {
        status: 'interrupted', interruptionReason: 'serviceRestart', error: '重启后原执行会话未加载，任务未自动重复启动',
      };
      if ((recovering || turnId) && idle && found && !terminal.has(found.status)) return {
        status: 'interrupted', text: resultFrom(found).text, error: '原执行已不在运行，任务未自动重复启动',
      };
      if (!found) return recovering
        ? { status: 'interrupted', interruptionReason: 'serviceRestart', error: '重启后未找到原执行，任务未自动重复启动' }
        : { status: 'unknown', error: '尚未在原会话中确认这次执行' };
      if (!turnId) {
        await controls.checkpoint({ threadId, turnId: found.id });
        turnId = found.id;
      }
      await observeOutput('turn/completed', { turn: found });
      if (terminal.has(found.status)) return resultFrom(found);
      if (value.thread?.status?.type === 'notLoaded') return { status: 'unknown', error: '原执行会话已断开，正在等待状态核对' };
      await started();
      if (controls.signal.aborted) await interrupt();
      return null;
    };
    const unsubscribeHealth = client.subscribeHealth?.(event => {
      if (!['recovering', 'recovered', 'failed'].includes(event.phase) || ended) return;
      queue(async () => { const result = await check(); if (result) finish(result); });
    });
    const aborted = () => { void interrupt().catch(() => {}); };
    controls.signal.addEventListener('abort', aborted);
    const pause = async save => {
      const turn = await readLast(turnId);
      if (ended || terminal.has(turn.status)) {
        if (!ended) finish(resultFrom(turn));
        return;
      }
      if (turn.status !== 'inProgress' || interrupting) throw Error('原执行正在变化');
      const before = snapshot(turn);
      if (pendingTools.size) throw Error('外部操作尚在执行');
      await save(before);
      saved = before;
      if (ended || controls.signal.aborted || interrupting) return;
      if (pendingTools.size) throw Error('记录进度期间开始了新的外部操作');
      releaseInterrupt = true;
      interruptReceipt = interrupt();
      await interruptReceipt;
      if (!ended) {
        const confirmed = await readLast(turnId);
        if (terminal.has(confirmed.status)) finish(resultFrom(confirmed));
      }
    };
    active.set(task.id, { interrupt, finish, pause, settled: () => serial });
    let checking = false;
    const healthTimer = setInterval(() => {
      if (ended || checking || (!turnId && !recovering)) return;
      checking = true;
      queue(async () => {
        try { const result = await check(); if (result) finish(result); }
        finally { checking = false; }
      });
    }, healthIntervalMs);
    healthTimer.unref?.();
    try {
      if (recovering) {
        const result = await check();
        if (result) return settleModelFailure(result);
      } else {
        if (controls.signal.aborted) return { status: 'interrupted', text: '' };
        if (task.resume) {
          const prior = await readLast(task.resume.turnId);
          if (terminal.has(prior.status) && prior.status !== 'interrupted') return settleModelFailure(resultFrom(prior));
          if (prior.status !== 'interrupted' || task.resume.threadId !== threadId) throw Error('发布暂停的原执行需核对');
          if (task.resume.lastItemId && !prior.items?.some(item => item.id === task.resume.lastItemId))
            throw Error('原线程缺少已记录的进度，请先核对历史');
          const { operations } = snapshot(prior);
          if (task.resume.operations.some(op => !operations.some(item => item.id === op.id && item.status === op.status)))
            throw Error('原操作回执发生变化，请核对后续办');
          if (controls.signal.aborted) return { status: 'interrupted', text: '' };
        }
        // Persist intent before the side effect. Lost RPC acknowledgment is reconciled, never replayed.
        await controls.checkpoint({ threadId, starting: true, registrationPending: false, previousTurnIds });
        if (route.modelProviderId) {
          try {
            modelProviders?.resolveRoute({ modelProviderId: route.modelProviderId, model: route.model });
            Object.assign(route, modelProviders?.assertChannelAvailable?.(route.modelProviderId));
          }
          catch (error) { return { status: 'failed', text: '', error: fail(error, route, threadId, turnId) || error.message }; }
        }
        if (controls.signal.aborted) return { status: 'interrupted', text: '' };
        startRequested = true;
        try {
          if (traceId) latency.stage(traceId,"dispatch");
          const response = await startTurn(client, { ...turnOptions, threadId, input, messageSender:taskSender(task) });
          if (!response?.turn?.id) throw Error('运行时没有返回执行编号');
          turnId ||= response.turn.id;
          if (traceId) latency.stage(traceId,"runtime_ack");
          await started();
          if (controls.signal.aborted) await interrupt();
          if (earlyErrors.has(turnId)) finish({ status: 'failed', modelError: earlyErrors.get(turnId), text });
          if (response.turn.id === turnId) await observeOutput('turn/completed', response);
          if (terminal.has(response.turn.status)) {
            await prepared.onHistory?.(response.turn);
            finish(resultFrom(response.turn));
          }
        } catch (error) {
          const known = modelFailure(error).code;
          const reason = fail(error, route, threadId, turnId);
          if (known === 'balance' || known === 'rate_limit' || known === 'authentication')
            return { status: 'failed', text: '', error: reason || error.message };
          trace({ event: 'native_start_reconcile', taskId: task.id });
          try { const result = await check(); if (result) return settleModelFailure(result); }
          catch { throw Object.assign(new Error(reason || error.message), { ambiguous: true }); }
        }
      }
      const result = settleModelFailure(await completion);
      if (!releaseInterrupt || result.status !== 'interrupted' || controls.signal.aborted) return result;
      let final;
      try {
        await interruptReceipt;
        final = await finalCheckpoint(client, threadId, turnId, saved, observedTools);
      } catch { final = { verificationPending: true, missing: [...observedTools] }; }
      return { ...result, releaseInterrupted: true, final };
    } finally {
      prepared.onFinished?.();
      clearInterval(healthTimer);
      unsubscribe?.(); unsubscribeHealth?.(); controls.signal.removeEventListener('abort', aborted); active.delete(task.id);
    }
  };
  return {
    async execute(task, controls) {
      const source = sourceFor(task);
      const execute = () => run(task, controls, false);
      if (source?.kind !== 'assistant') return execute();
      const root = projectFor(source.projectId);
      if (!root) return { status: 'interrupted', error: '找不到任务所属项目' };
      return withProjectAccess(root, execute);
    },
    observe: (task, controls) => run(task, controls, true),
    verifyPause: async task => {
      const { client, threadId } = await resolve(task, {}, { recovering: true });
      if (threadId !== task.resume.threadId) throw Error('原线程已变化');
      return finalCheckpoint(client, threadId, task.resume.turnId, task.resume, task.resume.missing);
    },
    pause: async (task, save) => {
      const run = active.get(task.id);
      if (!run) throw Error('原执行已经退出');
      await run.pause(save);
    },
    cancel: async task => { await active.get(task.id)?.interrupt(); },
    // Resolves once handlers already in flight (e.g. turn/started room updates) settle, so close never races later writes.
    detach: () => {
      const runs = [...active.values()];
      for (const run of runs) run.finish({ status: 'unknown', error: '服务正在关闭，执行状态将在启动时核对' });
      return Promise.allSettled(runs.map(run => run.settled()));
    },
  };
}
