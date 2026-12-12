import { turnOutcomes as terminalStates } from "../../windows/server/execution/protocol.mjs";
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export { terminalStates };

// The release lease ends before dispatch. The per-task receipt survives until controls.started commits.
export function pendingReleaseJob(state) {
  const jobs = new Set();
  if (state?.releaseHold) jobs.add(state.releaseHold);
  for (const task of state?.tasks || []) {
    if (task.kind !== 'delegation' || task.cancelRequested || !task.resume?.job
      || !['queued','starting'].includes(task.state)) continue;
    if (!task.resume.threadId || task.resume.threadId !== task.runtime?.threadId || !task.resume.turnId
      || (task.runtime.turnId && task.runtime.turnId !== task.resume.turnId))
      throw fail('待续办任务与原线程或轮次不匹配');
    jobs.add(task.resume.job);
  }
  if (jobs.size > 1) throw fail('待续办任务对应不同发布作业');
  return jobs.values().next().value;
}
const maxReconciliationFailures = 3;
const copy = value => structuredClone(value);
const fail = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });

/** Durable, channel-independent task queue. Runtime and message delivery are injected.
 * execute/observe return only when a native turn is terminal; checkpoint persists native IDs.
 * deliver MUST deduplicate by delivery.id. Startup never replays an ambiguous native start.
 */
export async function createTaskKernel({ stateFile, runtime, deliver, expectedRelease, validate = () => {},
  broadcast = () => {}, log = () => {}, recoverDelivery = () => false, now = () => new Date().toISOString(), recoveryIntervalMs = 15000 }) {
  let state = { version: 1, tasks: [], deliveries: [] };
  try { state = JSON.parse(await fs.readFile(stateFile, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (state.version !== 1 || !Array.isArray(state.tasks) || !Array.isArray(state.deliveries)) throw new Error('任务记录格式错误');
  if (expectedRelease && pendingReleaseJob(state) !== expectedRelease) throw fail('回退账本与暂停作业不匹配');
  const commitListeners = new Set();
  let writes = Promise.resolve();
  let closed = false;
  let scheduled = false;
  let hold = state.releaseHold || '';
  const running = new Map();
  const startWaiters = new Map();
  const delivering = new Set();
  const notifications = new Set();
  const emit = event => {
    try { log(event); } catch {}
    try { broadcast({ type: 'tasks_changed', ...event }); } catch {}
    if (event.event === 'task_started' || event.event === 'task_terminal') {
      for (const resolve of startWaiters.get(event.taskId) || []) resolve();
      startWaiters.delete(event.taskId);
    }
  };
  // Commit a cloned state: failed writes cannot leak accepted tasks into memory.
  const mutate = operation => {
    if (closed) return Promise.reject(fail('任务服务已关闭'));
    const work = writes.then(async () => {
      const next = copy(state);
      const result = await operation(next);
      await fs.mkdir(path.dirname(stateFile), { recursive: true });
      const temporary = `${stateFile}.${randomUUID()}.tmp`;
      try {
        const file = await fs.open(temporary, 'wx', 0o600);
        try { await file.writeFile(JSON.stringify(next)); await file.sync(); }
        finally { await file.close(); }
        await fs.rename(temporary, stateFile);
      } catch (error) { await fs.rm(temporary, { force: true }).catch(() => {}); throw error; }
      state = next;
      for(const notify of commitListeners)notify();
      return copy(result);
    });
    writes = work.catch(() => {});
    return work;
  };
  const find = id => state.tasks.find(task => task.id === id);
  const requireTask = (data, id) => {
    const task = data.tasks.find(item => item.id === id);
    if (!task) throw fail('任务不存在', 404);
    return task;
  };
  const newTask = (input, requestKey) => ({ ...copy(input), id: randomUUID(), requestKey,
    state: ['external', 'followup'].includes(input.kind) ? 'recovering' : 'queued',
    runtime: ['external', 'followup'].includes(input.kind) ? copy(input.runtime || {}) : {},
    cancelRequested: false, createdAt: now(), updatedAt: now() });
  const hasRecoveryEvidence = task => Boolean(task.runtime?.threadId && task.runtime?.turnId);
  const complete = async (id, result) => {
    if (!terminalStates.has(result?.status)) throw new Error('运行适配器没有提供终态');
    const task = await mutate(data => {
      const current = requireTask(data, id);
      if (terminalStates.has(current.state)) return current;
      // A release interrupt is never a user cancellation or a deliverable result.
      if (current.pauseIntent && !current.cancelRequested && result.status === 'interrupted' && result.releaseInterrupted) {
        current.resume = { ...current.pauseIntent, ...result.final };
        delete current.pauseIntent;
        current.state = current.resume.verificationPending || data.releaseHold === current.resume.job ? 'paused' : 'queued';
        current.updatedAt = now();
        return current;
      }
      delete current.pauseIntent;
      const stopped = current.cancelRequested && result.status === 'completed';
      Object.assign(current, { state: stopped ? 'interrupted' : result.status, result: stopped ? '' : String(result.text || ''), error: stopped ? '' : String(result.error || ''), updatedAt: now() });
      if (current.state === 'interrupted' && !current.cancelRequested && result.interruptionReason) current.interruptionReason = result.interruptionReason;
      data.deliveries.push({ id: `result:${id}`, taskId: id, state: 'pending', attempts: 0 });
      return current;
    });
    if (!terminalStates.has(task.state)) return;
    emit({ event: 'task_terminal', taskId: id, state: task.state, conversationId: task.conversationId });
  };
  const reconciliationFailed = async (id, error) => {
    const task = await mutate(data => {
      const current = requireTask(data, id);
      current.reconciliationFailures = (current.reconciliationFailures || 0) + 1;
      current.state = 'needs-reconciliation';
      current.error = error || '执行状态待核对';
      return current;
    });
    if (task.reconciliationFailures >= maxReconciliationFailures) {
      await complete(id, { status: 'interrupted', error: task.error });
    } else emit({ event: 'task_reconciliation_required', taskId: id });
  };
  const checkpoint = (id, patch) => mutate(data => {
    const task = requireTask(data, id);
    if (terminalStates.has(task.state)) throw fail('任务已经结束');
    task.runtime = { ...task.runtime, ...copy(patch) };
    task.updatedAt = now();
    return task;
  });
  const recordInput = (id, input) => mutate(data => {
    const task = requireTask(data, id);
    task.inputs ||= [];
    const existing = task.inputs.find(item => item.requestId === input.requestId);
    if (existing) {
      if (existing.text !== input.text) throw fail('交接标识已用于其他内容', 409);
      return existing;
    }
    task.inputs.push(copy(input));
    task.updatedAt = now();
    return input;
  });
  const acceptInput = (id, requestId) => mutate(data => {
    const input = requireTask(data, id).inputs?.find(item => item.requestId === requestId);
    if (!input) throw fail('交接输入不存在', 404);
    input.accepted = true;
    return input;
  });
  const cancelInput = (id, requestId) => mutate(data => {
    const input = requireTask(data, id).inputs?.find(item => item.requestId === requestId);
    if (!input) throw fail('交接输入不存在', 404);
    input.cancelled = true;
    return input;
  });
  const linkInput = (id, requestId, turnId) => mutate(data => {
    const input = requireTask(data, id).inputs?.find(item => item.requestId === requestId);
    if (!input) throw fail('交接输入不存在', 404);
    input.turnId = turnId;
    return input;
  });
  const recordProgress = (id, item) => mutate(data => {
    const task = requireTask(data, id);
    task.progress ||= [];
    const existing = item?.id ? task.progress.find(entry => entry.id === item.id) : null;
    if (existing) {
      if (existing.text !== item.text) throw fail('进度标识已用于其他内容', 409);
      return existing;
    }
    const progress = { id: String(item.id), text: String(item.text || ''), phase: item.phase || 'commentary',
      createdAt: item.createdAt || now() };
    task.progress.push(progress);
    task.updatedAt = progress.createdAt;
    return progress;
  });
  const attributeFollowup = (id, parentTaskId, submissionId, sourceTaskId) => mutate(data => {
    const task = requireTask(data, id);
    if (task.kind !== 'followup') throw fail('不是续派任务');
    task.assistantFollowup = { parentTaskId, submissionId, sourceTaskId };
    return task;
  });
  const execute = async (id, recovering) => {
    const controller = new AbortController();
    const entry = { controller, promise: null };
    running.set(id, entry);
    entry.promise = (async () => {
      try {
        const task = await mutate(data => {
          const current = requireTask(data, id);
          if (!recovering && current.resume && current.state === 'queued') {
            // Claim once before native start. An ambiguous start must never replay the old turn.
            current.runtime.turnId = '';
            current.runtime.starting = false;
          }
          if (!terminalStates.has(current.state)) current.state = recovering ? 'recovering' : 'starting';
          if (!recovering) current.updatedAt = now();
          return current;
        });
        if (terminalStates.has(task.state)) return;
        if (task.cancelRequested) controller.abort();
        const controls = {
          signal: controller.signal,
          checkpoint: patch => checkpoint(id, patch),
          started: async patch => {
            await mutate(data => {
              const current = requireTask(data, id);
              if (terminalStates.has(current.state)) return;
              Object.assign(current.runtime, copy(patch));
              if (current.resume && !recovering) {
                (current.releaseHistory ||= []).push({ ...current.resume, resumedTurnId: patch.turnId });
                delete current.resume;
              }
              current.state = current.cancelRequested ? 'stopping' : 'running';
              current.reconciliationFailures = 0;
              if (!recovering) current.updatedAt = now();
            });
            if (!recovering) emit({ event: 'task_started', taskId: id, conversationId: task.conversationId });
          },
          delegate: input => delegate(id, input),
        };
        const result = recovering ? await runtime.observe(task, controls) : await runtime.execute(task, controls);
        if (result?.status === 'unknown') {
          await reconciliationFailed(id, result.error);
        } else if (!closed) await complete(id, result);
      } catch (error) {
        if (closed) return;
        // Adapter must identify ambiguous side effects; unknown starts cannot be called failed or replayed.
        if (error.ambiguous || recovering) {
          await reconciliationFailed(id, error.message);
        } else await complete(id, { status: 'failed', error: error.message });
      }
    })().catch(error => emit({ event: 'task_storage_failed', taskId: id, code: error.code || 'unknown' }))
      .finally(() => { running.delete(id); schedule(); });
    return entry.promise;
  };
  const dispatch = async deliveryId => {
    delivering.add(deliveryId);
    try {
      const delivery = await mutate(data => {
        const item = data.deliveries.find(item => item.id === deliveryId);
        item.state = 'delivering'; item.attempts += 1;
        const attempt = copy(item);
        delete item.retryRequested;
        return attempt;
      });
      const task = copy(find(delivery.taskId));
      const receipt = await deliver({ ...delivery, task });
      await mutate(data => {
        const item = data.deliveries.find(item => item.id === deliveryId);
        item.state = 'delivered'; item.receipt = receipt ?? null; item.error = '';
        // Result continuation is committed with delivery acknowledgment, with no parent/child lock held.
        const sourceStopped = data.tasks.find(candidate => candidate.id === task.parentTaskId)?.cancelRequested;
        if (task.replyTo && !task.suppressContinuation && !sourceStopped) {
          const key = `continuation:${task.id}`;
          if (!data.tasks.some(candidate => candidate.requestKey === key)) {
            data.tasks.push(newTask({ ...task.replyTo, parentTaskId: task.parentTaskId, resultOf: task.id,
              title: task.title, instructions: `交接任务结果（这是已有任务的反馈，请先核验再决定后续处理）：\n${task.title}\n状态：${task.state}\n${task.error || task.result}`,
              attachments: [], kind: 'continuation' }, key));
          }
        }
      });
      emit({ event: 'task_result_delivered', taskId: task.id, deliveryId });
    } catch (error) {
      await mutate(data => { const item = data.deliveries.find(item => item.id === deliveryId); item.state = 'failed'; item.error = error.message; });
      emit({ event: 'task_delivery_failed', deliveryId });
    } finally { delivering.delete(deliveryId); schedule(); }
  };
  function schedule() {
    if (closed || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (closed || hold) return;
      const busy = new Set([...running.keys()].map(id => find(id)?.lane));
      // Unknown native activity keeps its own lane occupied until reconciliation confirms termination.
      for (const task of state.tasks) if (task.state === 'needs-reconciliation') busy.add(task.lane);
      for (const task of state.tasks) {
        if (!['queued', 'recovering'].includes(task.state) || busy.has(task.lane)) continue;
        busy.add(task.lane);
        void execute(task.id, task.state === 'recovering');
      }
      for (const delivery of state.deliveries) {
        if (delivery.state !== 'pending' || delivering.has(delivery.id)) continue;
        const promise = dispatch(delivery.id).catch(error => emit({ event: 'task_storage_failed', code: error.code || 'unknown' }));
        notifications.add(promise); void promise.finally(() => notifications.delete(promise));
      }
    });
  }
  const enqueue = async input => {
    if (closed) throw fail('任务服务已关闭');
    if (!input.requestKey || !input.lane || !input.conversationId || (!input.agentId && input.source?.kind !== 'conversation')) throw fail('任务来源或执行员工不完整', 400);
    await validate(copy(input));
    const task = await mutate(data => {
      if (hold) throw fail('正在发布，任务派发已暂停', 503);
      const existing = data.tasks.find(task => task.requestKey === input.requestKey);
      if (existing) {
        if (input.source?.kind === 'conversation' && (existing.title !== input.title || existing.instructions !== input.instructions
          || existing.modelProviderId !== input.modelProviderId || existing.model !== input.model
          || (existing.reasoningEffort || '') !== (input.reasoningEffort || ''))) throw fail('交接标识已用于其他任务', 409);
        return existing;
      }
      if (input.kind === 'delegation') {
        const parent = requireTask(data, input.parentTaskId);
        if (terminalStates.has(parent.state) || parent.cancelRequested) throw fail('来源任务已结束或正在停止');
        const ancestors = [parent.id]; const seen = new Set();
        while (ancestors.length) {
          const id = ancestors.pop(); if (!id || seen.has(id)) continue; seen.add(id);
          const ancestor = data.tasks.find(task => task.id === id); if (!ancestor) continue;
          if (ancestor.kind === 'delegation' && ancestor.agentId === input.agentId
            && ancestor.instructions.trim() === input.instructions.trim()) throw fail('这项工作已在当前交接链中派发，请读取已有结果或补充新的要求');
          ancestors.push(ancestor.parentTaskId, ancestor.resultOf);
        }
      }
      const task = newTask(input, input.requestKey);
      data.tasks.push(task);
      return task;
    });
    emit({ event: 'task_accepted', taskId: task.id, conversationId: task.conversationId, agentId: task.agentId });
    schedule();
    return task;
  };
  const waitForStart = async (id, timeoutMs = 15000) => {
    const current = find(id);
    if (!current) throw fail('任务不存在', 404);
    const settled = task => task.state === 'running' || terminalStates.has(task.state);
    if (settled(current)) return copy(current);
    await new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer);
        startWaiters.get(id)?.delete(finish);
        if (!startWaiters.get(id)?.size) startWaiters.delete(id);
        resolve();
      };
      // Keep this timer referenced: a caller is awaiting it, and it is bounded and cleared on start/terminal.
      const timer = setTimeout(finish, Math.max(0, Number(timeoutMs) || 0));
      const waiters = startWaiters.get(id) || new Set();
      waiters.add(finish);
      startWaiters.set(id, waiters);
    });
    return copy(find(id));
  };
  async function delegate(parentId, input) {
    const parent = find(parentId);
    if (!parent || terminalStates.has(parent.state) || parent.cancelRequested) throw fail('来源任务已结束或正在停止');
    if (!input.requestId || !input.instructions?.trim() || !input.title?.trim()) throw fail('交接标识、任务标题和要求不能为空', 400);
    const target = { ...input, conversationId: input.conversationId || parent.conversationId,
      lane: input.lane || `${input.conversationId || parent.conversationId}:${input.agentId}`,
      requestKey: `handoff:${parentId}:${input.requestId}`, parentTaskId: parentId, kind: 'delegation',
      replyTo: { conversationId: parent.conversationId, agentId: parent.agentId, lane: parent.lane, source: parent.source,
        resumeThreadId: parent.runtime.threadId },
      source: input.source || parent.source };
    delete target.requestId;
    return enqueue(target);
  }
  const cancel = async (id, { suppressContinuation = false, nativeAlreadyInterrupted = false } = {}) => {
    const task = await mutate(data => {
      const task = requireTask(data, id);
      if (terminalStates.has(task.state)) {
        if (nativeAlreadyInterrupted) task.cancelRequested = true;
        return task;
      }
      if (suppressContinuation) task.suppressContinuation = true;
      task.cancelRequested = true; task.updatedAt = now();
      if (['queued', 'paused'].includes(task.state)) {
        task.state = 'interrupted'; task.result = ''; task.error = '';
        data.deliveries.push({ id: `result:${id}`, taskId: id, state: 'pending', attempts: 0 });
      } else if (task.state !== 'needs-reconciliation') task.state = 'stopping';
      return task;
    });
    if (!nativeAlreadyInterrupted) {
      running.get(id)?.controller.abort();
      if (!terminalStates.has(task.state)) await runtime.cancel?.(task);
    }
    emit({ event: 'task_stop_requested', taskId: id });
    schedule();
    return copy(find(id));
  };
  const eligible = task => task.kind === 'delegation' && task.state === 'running'
    && !task.cancelRequested && hasRecoveryEvidence(task) && running.has(task.id);
  const releaseBlocked = () => state.tasks.some(task => !terminalStates.has(task.state)
    && task.state !== 'queued' && !(hold && task.state === 'paused' && !task.resume?.verificationPending && task.resume?.job === hold)
    && (hold || !eligible(task)));
  async function resumeRelease(job) {
    if (!hold) return;
    if (hold !== job) throw fail('发布作业不匹配');
    await mutate(data => {
      for (const task of data.tasks) {
        if (task.state === 'paused' && task.resume?.job === job && !task.resume.verificationPending && !task.cancelRequested) task.state = 'queued';
      }
      delete data.releaseHold;
    });
    hold = '';
    schedule();
  }
  async function pauseRelease(job) {
    if (!job || hold || releaseBlocked()) throw fail('有任务正在启动、停止或核对');
    hold = job;
    try {
      await mutate(data => { data.releaseHold = job; });
      for (const task of state.tasks.filter(eligible)) {
        const entry = running.get(task.id);
        if (!entry || !eligible(find(task.id))) continue;
        await runtime.pause(task, snapshot => mutate(data => {
          const current = requireTask(data, task.id);
          if (data.releaseHold !== job || hold !== job || !eligible(current) || current.runtime.turnId !== task.runtime.turnId)
            throw fail('任务状态已改变');
          current.pauseIntent = { job, at: now(), threadId: task.runtime.threadId, turnId: task.runtime.turnId,
            progressCount: current.progress?.length || 0, ...snapshot };
        }));
        await entry.promise;
        if (find(task.id)?.resume?.verificationPending) throw fail('暂停时新增的外部操作结果待核对，发布已延后');
      }
      await writes;
      if (hold !== job || running.size || releaseBlocked()) throw fail('后台任务暂停未获确认');
    } catch (error) {
      if (hold === job) await resumeRelease(job);
      throw error;
    }
  }
  // Persist the recovery decision before accepting new messages. Recovery is
  // observation-only: no execution is retried and no timestamps are refreshed.
  await mutate(data => {
    const currentTime = Date.parse(now());
    for (const task of data.tasks) {
      if (terminalStates.has(task.state)) continue;
      if (task.state === 'paused' && task.resume && (task.resume.verificationPending || task.resume.job === data.releaseHold)) continue;
      // A claimed continuation may exit before the durable turn/start intent. Never replay after that intent.
      if (task.state === 'starting' && task.resume && !task.cancelRequested && task.runtime.starting === false)
        task.state = 'queued';
      if (task.state === 'queued' && (data.releaseHold || task.resume)) continue;
      const lastActivity = Date.parse(task.updatedAt || task.createdAt);
      const exhausted = task.reconciliationFailures >= maxReconciliationFailures;
      const verifiable = !exhausted && hasRecoveryEvidence(task)
        && Number.isFinite(lastActivity) && currentTime - lastActivity <= 30 * 60 * 1000;
      task.state = verifiable ? 'recovering' : 'interrupted';
      if (!verifiable && !exhausted) {
        if (!task.cancelRequested) task.interruptionReason = 'serviceRestart';
        task.error = task.runtime?.threadId && task.runtime?.turnId
          ? '服务重启时任务已超过 30 分钟没有活动'
          : '服务重启时没有可核对的运行证据';
      }
    }
    for (const delivery of data.deliveries) {
      if (delivery.state === 'delivering') delivery.state = 'pending';
      else if (delivery.state === 'failed') {
        const task = data.tasks.find(candidate => candidate.id === delivery.taskId);
        const parent = data.tasks.find(candidate => candidate.id === (task?.assistantFollowup?.sourceTaskId || task?.parentTaskId));
        if (recoverDelivery(delivery, task, parent)) delivery.state = 'pending';
      }
    }
  });
  const verifying = new Set();
  const verifyPaused = async task => {
    if (hold || closed || verifying.has(task.id)) return;
    verifying.add(task.id);
    try {
      const final = await runtime.verifyPause(copy(task));
      await mutate(data => {
        const current = requireTask(data, task.id);
        if (current.state !== 'paused' || current.cancelRequested || current.resume?.turnId !== task.resume.turnId) return;
        Object.assign(current.resume, final);
        if (!final.verificationPending) current.state = 'queued';
      });
      schedule();
    } finally { verifying.delete(task.id); }
  };
  const recoveryTimer = setInterval(() => {
    for (const task of state.tasks) if (task.state === 'paused' && task.resume?.verificationPending)
      void verifyPaused(task).catch(() => emit({ event: 'task_reconciliation_required', taskId: task.id }));
    if (closed || !state.tasks.some(task => task.state === 'needs-reconciliation')) return;
    void mutate(data => {
      for (const task of data.tasks) {
        if (task.state !== 'needs-reconciliation') continue;
        task.state = hasRecoveryEvidence(task) ? 'recovering' : 'interrupted';
        if (task.state === 'interrupted') task.error = '恢复核对缺少可验证的原执行编号';
      }
    }).then(schedule).catch(error => emit({ event: 'task_recovery_failed', code: error.code || 'unknown' }));
  }, recoveryIntervalMs);
  recoveryTimer.unref?.();
  schedule();
  return {
    releaseHold: () => hold, releaseBlocked, pauseRelease, resumeRelease,
    releaseTurns: () => state.tasks.filter(eligible).map(task => task.runtime),
    enqueue, delegate, waitForStart, recordInput, recordProgress, acceptInput, cancelInput, linkInput, attributeFollowup, cancel,
    onTaskCommit: notify => {commitListeners.add(notify);return ()=>commitListeners.delete(notify);},
    list: () => copy(state.tasks), deliveries: () => copy(state.deliveries), get: id => copy(find(id)),
    hasPendingWork: () => state.tasks.some(task => !terminalStates.has(task.state)),
    retryDelivery: async id => { await mutate(data => {
      const delivery = data.deliveries.find(item => item.id === id);
      if (!delivery) throw fail('结果通知不存在', 404);
      if (delivery.state === 'failed') { delivery.state = 'pending'; delivery.retryRequested = true; }
    }); schedule(); },
    reconcile: async id => {
      const paused = find(id);
      if (paused?.state === 'paused' && paused.resume?.verificationPending) return verifyPaused(paused);
      await mutate(data => {
        const task = requireTask(data, id);
        if (task.state === 'needs-reconciliation') {
          task.state = hasRecoveryEvidence(task) ? 'recovering' : 'interrupted';
          if (task.state === 'interrupted') task.error = '恢复核对缺少可验证的原执行编号';
        }
      });
      schedule();
    },
    // Detach without cancelling native work: the next instance must observe its authoritative state.
    close: async () => { closed = true; clearInterval(recoveryTimer); await runtime.detach?.(); await writes; await Promise.allSettled([...notifications]); await writes; },
  };
}
