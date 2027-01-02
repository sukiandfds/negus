import { hasRecoveryEvidence, maxReconciliationFailures, pendingDelivery, reconcileState, recoverTasks } from './task-recovery.mjs';
import { taskSourceActor } from './employee-task-access.mjs';
import { createTaskTree } from './task-tree.mjs';
import { taskModelSettings, startupConfirmed } from './task-startup.mjs';
import { turnOutcomes as terminalStates } from "../execution/protocol.mjs";
import { createStateWriter, readJsonFile } from '../persistence/json-file.mjs';
import { randomUUID } from 'node:crypto';

export { terminalStates };

export const pendingFollowup = input => input.requestId !== 'initial' && input.accepted && !input.cancelled && !input.turnId;
const copy = value => structuredClone(value);
const fail = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });

/** Durable, channel-independent task queue. Runtime and message delivery are injected.
 * execute/observe return only when a native turn is terminal; checkpoint persists native IDs.
 * deliver MUST deduplicate by delivery.id. Startup never replays an ambiguous native start.
 */
export async function createTaskKernel({ stateFile, runtime, deliver, prepareTask, deferStart = false, validate = () => {},
  broadcast = () => {}, log = () => {}, onDeliveryState = () => {}, recoverDelivery = () => false, now = () => new Date().toISOString(), recoveryIntervalMs = 15000 }) {
  let state = await readJsonFile(stateFile, { version: 1, tasks: [], deliveries: [] });
  if (state.version !== 1 || !Array.isArray(state.tasks) || !Array.isArray(state.deliveries)) throw new Error('任务记录格式错误');
  const commitListeners = new Set();
  let closed = false;
  let scheduled = false;
  let hold = state.releaseHold || '';
  const running = new Map();
  const delivering = new Set();
  const notifications = new Set();
  const emit = event => {
    try { log(event); } catch {}
    try { broadcast({ type: 'tasks_changed', ...event }); } catch {}
  };
  let byId, byThread, tree, followups;
  const taskTree = () => (tree ??= createTaskTree(state.tasks));
  const hasFollowup = submissionId => {
    followups ??= new Set(state.tasks.filter(task => task.kind === 'followup').map(task => task.submissionId));
    return followups.has(submissionId);
  };
  const writer = createStateWriter(stateFile, () => state, next => {
    state = next;
    byId = null;
    byThread = null;
    tree = null;
    followups = null;
    for (const notify of commitListeners) notify();
  });
  const mutate = operation => closed ? Promise.reject(fail('任务服务已关闭')) : writer.update(operation);
  const find = id => {
    byId ??= new Map(state.tasks.map(task => [task.id, task]));
    return byId.get(id);
  };
  const threadTasks = threadId => {
    byThread ??= Map.groupBy(state.tasks, task => task.runtime?.threadId);
    return byThread.get(threadId) || [];
  };
  const tasksForThread = threadId => copy(threadTasks(threadId));
  const creatorForThread = threadId => {
    const first = threadTasks(threadId).find(task => task.kind === 'delegation');
    return taskSourceActor(first?.source)?.name;
  };
  const backgroundForThread = threadId => {
    const task = threadTasks(threadId).findLast(task => task.background);
    return task && taskModelSettings(task);
  };
  // Directory, routing and status views do not need prompts, progress or results.
  const summaries = () => state.tasks.map(task => ({
    id: task.id, kind: task.kind, state: task.state, error: task.error, agentId: task.agentId,
    conversationId: task.conversationId, title: task.title, archived: task.archived,
    createdAt: task.createdAt, updatedAt: task.updatedAt,
    ...taskModelSettings(task),
    runtime: { threadId: task.runtime?.threadId },
    source: { roomId: task.source?.roomId, projectId: task.source?.projectId, actor: copy(taskSourceActor(task.source)) },
  }));
  const requireTask = (data, id) => {
    const task = data.tasks.find(item => item.id === id);
    if (!task) throw fail('任务不存在', 404);
    return task;
  };
  const newTask = (input, requestKey) => ({ ...copy(input), id: randomUUID(), requestKey,
    state: ['external', 'followup'].includes(input.kind) ? 'recovering' : 'queued',
    runtime: ['external', 'followup'].includes(input.kind) ? copy(input.runtime || {}) : {},
    cancelRequested: false, createdAt: now(), updatedAt: now() });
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
      data.deliveries.push(pendingDelivery(id));
      return current;
    });
    if (!terminalStates.has(task.state)) return;
    onDeliveryState(task,'delivery_expected');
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
  const updateInput = (id, requestId, patch) => mutate(data => {
    const input = requireTask(data, id).inputs?.find(item => item.requestId === requestId);
    if (!input) throw fail('交接输入不存在', 404);
    return Object.assign(input, patch);
  });
  const acceptInput = (id, requestId) => updateInput(id, requestId, { accepted: true });
  const cancelInput = (id, requestId) => updateInput(id, requestId, { cancelled: true });
  const linkInput = (id, requestId, turnId) => updateInput(id, requestId, { turnId });
  const recordProgress = (id, item) => mutate(data => {
    const task = requireTask(data, id);
    task.progress ||= [];
    const existing = item?.id ? task.progress.find(entry => entry.id === item.id) : null;
    if (existing) {
      if (existing.text !== item.text) throw fail('进度标识已用于其他内容', 409);
      return existing;
    }
    const progress = { id: String(item.id), text: String(item.text || ''), phase: item.phase || 'commentary',
      createdAt: item.createdAt || now(), ...(item.actor && { actor: item.actor }),
      ...(item.artifactIds?.length && { artifactIds: item.artifactIds }) };
    task.progress.push(progress);
    task.updatedAt = progress.createdAt;
    return progress;
  }).then(progress => {
    emit({ event: 'task_progress', taskId: id });
    return progress;
  });
  // The source can be identified before or after the native receipt commits.
  const resumeFollowup = (task, delivery) => {
    if (!task.assistantFollowup || task.cancelRequested || !delivery?.nativeOnlyFollowup) return false;
    delivery.state = 'pending';
    delete delivery.receipt;
    delete delivery.nativeOnlyFollowup;
    return true;
  };
  const attribute = (data, task, association) => {
    if (task.kind !== 'followup') throw fail('不是续派任务');
    if (task.assistantFollowup || task.cancelRequested) return;
    const parent = requireTask(data, association.parentTaskId);
    const input = parent.inputs?.find(item => item.submissionId === association.submissionId);
    if (!input?.accepted || input.cancelled || input.sourceTaskId !== association.sourceTaskId) return;
    task.assistantFollowup = association;
    const delivery = data.deliveries.find(item => item.taskId === task.id);
    // Only reopen a native receipt written by this path, never backfill legacy deliveries.
    if (delivery?.state === 'delivered') resumeFollowup(task, delivery);
  };
  const attributeFollowup = async (id, association) => {
    await mutate(data => attribute(data, requireTask(data, id), association));
    schedule();
  };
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
        if (task.source?.kind === 'assistant' && task.parentTaskId) {
          const parent = find(task.parentTaskId);
          if (!parent || parent.cancelRequested || parent.state === 'interrupted')
            return complete(id, { status: 'interrupted', error: '来源任务已停止' });
        }
        if (task.cancelRequested) {
          if (!recovering) return complete(id, { status: 'interrupted' });
          controller.abort();
        }
        const controls = {
          signal: controller.signal,
          checkpoint: patch => checkpoint(id, patch),
          started: async patch => {
            const started = await mutate(data => {
              const current = requireTask(data, id);
              if (terminalStates.has(current.state)) return false;
              Object.assign(current.runtime, copy(patch));
              if (current.resume && !recovering) {
                (current.releaseHistory ||= []).push({ ...current.resume, resumedTurnId: patch.turnId });
                delete current.resume;
              }
              current.state = current.cancelRequested ? 'stopping' : 'running';
              current.reconciliationFailures = 0;
              if (!recovering) current.updatedAt = now();
              return current.state === 'running';
            });
            if (started) emit({ event: recovering ? 'task_resumed' : 'task_started', taskId: id, conversationId: task.conversationId });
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
  const acknowledgeDelivery = async (deliveryId, task, receipt, late = false) => {
    const nativeOnlyFollowup = task.kind === 'followup' && !task.assistantFollowup && task.runtime.turnId
      && receipt?.nativeTurnId === task.runtime.turnId;
    // close() drains in-flight deliveries. Acknowledge them before detaching.
    const acknowledged = await writer.update(data => {
      const item = data.deliveries.find(item => item.id === deliveryId);
      // A late receipt must not overwrite a newer attempt or run continuation twice.
      if (!item || (late && item.state !== 'failed') || item.state === 'delivered') return false;
      const current = requireTask(data, task.id);
      if (nativeOnlyFollowup) {
        item.nativeOnlyFollowup = true;
        if (resumeFollowup(current, item)) return false;
      }
      item.state = 'delivered'; item.receipt = receipt ?? null; item.error = '';
      // Result continuation is committed with delivery acknowledgment, with no parent/child lock held.
      const sourceStopped = data.tasks.find(candidate => candidate.id === task.parentTaskId)?.cancelRequested;
      if (task.replyTo && !current.cancelRequested && !current.suppressContinuation && !sourceStopped) {
        const key = `continuation:${task.id}`;
        if (!data.tasks.some(candidate => candidate.requestKey === key)) {
          data.tasks.push(newTask({ ...task.replyTo, parentTaskId: task.parentTaskId, resultOf: task.id,
            title: task.title, instructions: `交接任务结果（这是已有任务的反馈，请先核验再决定后续处理）：\n${task.title}\n状态：${task.state}\n${task.error || task.result}`,
            attachments: [], kind: 'continuation' }, key));
        }
      }
      return true;
    });
    if (!acknowledged) return;
    onDeliveryState(task,'delivery_complete');
    emit({ event: 'task_result_delivered', taskId: task.id, deliveryId });
    if (late) schedule();
  };
  const confirmLateDelivery = async (id, receipt) => {
    const delivery = state.deliveries.find(item => item.id === id);
    if (closed || delivery?.state !== 'failed') return;
    const task = find(delivery.taskId);
    if (task) await acknowledgeDelivery(id, task, receipt, true);
  };
  const dispatch = async deliveryId => {
    delivering.add(deliveryId);
    let task;
    try {
      const { delivery, snapshot } = await mutate(data => {
        const item = data.deliveries.find(item => item.id === deliveryId);
        item.state = 'delivering'; item.attempts += 1;
        const attempt = copy(item);
        delete item.retryRequested;
        return { delivery: attempt, snapshot: copy(requireTask(data, item.taskId)) };
      });
      task = snapshot;
      onDeliveryState(task,'delivery_start');
      const receipt = await deliver({ ...delivery, task });
      await acknowledgeDelivery(deliveryId, task, receipt);
    } catch (error) {
      if (closed) return; // The next instance recovers the in-flight delivery.
      await mutate(data => { const item = data.deliveries.find(item => item.id === deliveryId); item.state = 'failed'; item.error = error.message; });
      if (task) onDeliveryState(task,'delivery_failed');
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
    if (!input.requestKey || !input.lane || !input.conversationId || (!input.agentId && !['assistant', 'conversation'].includes(input.source?.kind))) throw fail('任务来源或执行员工不完整', 400);
    await validate(copy(input));
    const task = await mutate(async data => {
      if (hold) throw fail('正在发布，任务派发已暂停', 503);
      const existing = data.tasks.find(task => task.requestKey === input.requestKey);
      if (existing) {
        if (input.source?.kind === 'assistant' && (existing.source?.credentialId !== input.source.credentialId
          || existing.source.projectId !== input.source.projectId || existing.agentId !== input.agentId || existing.instructions !== input.instructions))
          throw fail('交接标识已用于其他任务');
        if (input.source?.kind === 'conversation' && (existing.title !== input.title || existing.instructions !== input.instructions
          || existing.modelProviderId !== input.modelProviderId || existing.model !== input.model
          || (existing.reasoningEffort || '') !== (input.reasoningEffort || ''))) throw fail('交接标识已用于其他任务', 409);
        if (input.kind === 'followup' && input.assistantFollowup) attribute(data, existing, input.assistantFollowup);
        return existing;
      }
      if (input.source?.kind === 'assistant' && input.parentTaskId) {
        const parent = requireTask(data, input.parentTaskId);
        if (parent.cancelRequested || parent.state === 'interrupted') throw fail('来源任务不可继续');
      }
      if (input.kind === 'delegation') {
        const parent = requireTask(data, input.parentTaskId);
        if (terminalStates.has(parent.state) || parent.cancelRequested) throw fail('来源任务已结束或正在停止');
        const ancestors = [parent.id]; const seen = new Set();
        while (ancestors.length) {
          const id = ancestors.pop(); if (!id || seen.has(id)) continue; seen.add(id);
          const ancestor = find(id);
          if (!ancestor) continue;
          if (ancestor.kind === 'delegation' && ancestor.agentId === input.agentId
            && ancestor.instructions.trim() === input.instructions.trim()) throw fail('这项工作已在当前交接链中派发，请读取已有结果或补充新的要求');
          ancestors.push(ancestor.parentTaskId, ancestor.resultOf);
        }
        if (seen.size >= 24) throw fail('交接链已达到轮次上限');
      }
      const task = newTask(input, input.requestKey);
      if (task.kind === 'followup' && input.assistantFollowup) {
        delete task.assistantFollowup;
        attribute(data, task, input.assistantFollowup);
      }
      await prepareTask?.(task, task.parentTaskId && requireTask(data, task.parentTaskId));
      data.tasks.push(task);
      return task;
    });
    emit({ event: 'task_accepted', taskId: task.id, conversationId: task.conversationId, agentId: task.agentId });
    schedule();
    return task;
  };
  const waitForStart = async (id, timeoutMs = 15000, waitForResult = false) => {
    const current = find(id);
    if (!current) throw fail('任务不存在', 404);
    const settled = task => (!waitForResult && startupConfirmed(task)) || terminalStates.has(task.state);
    if (settled(current)) return copy(current);
    await new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer);
        commitListeners.delete(check);
        resolve();
      };
      const check = () => { if (settled(find(id))) finish(); };
      const timer = setTimeout(finish, Math.max(0, Number(timeoutMs) || 0));
      commitListeners.add(check);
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
  const cancel = async (id, { suppressContinuation = false, skipNativeInterrupt = false, actor, expectedTurn } = {}) => {
    const task = await mutate(data => {
      const task = requireTask(data, id);
      if (expectedTurn && (task.runtime?.turnId !== expectedTurn || terminalStates.has(task.state))) throw fail('当前轮次已变化，请重新核对');
      if (terminalStates.has(task.state)) {
        if (skipNativeInterrupt) task.cancelRequested = true;
        return task;
      }
      if (suppressContinuation) task.suppressContinuation = true;
      if (!task.cancelRequested && actor?.id) task.stoppedBy = copy(actor);
      task.cancelRequested = true; task.updatedAt = now();
      if (['queued', 'paused'].includes(task.state)) {
        task.state = 'interrupted'; task.result = ''; task.error = '';
        data.deliveries.push(pendingDelivery(id));
      } else if (task.state !== 'needs-reconciliation') task.state = 'stopping';
      return task;
    });
    if (!skipNativeInterrupt) {
      running.get(id)?.controller.abort();
      if (!terminalStates.has(task.state)) await runtime.cancel?.(task);
    }
    emit({ event: 'task_stop_requested', taskId: id });
    if (task.state === 'interrupted') emit({ event: 'task_terminal', taskId: id, state: task.state, conversationId: task.conversationId });
    schedule();
    return copy(find(id));
  };
  const eligible = task => ['delegation', 'assistant'].includes(task.kind) && task.state === 'running'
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
  async function pauseRelease(job, { handoff = false } = {}) {
    if (!job || hold || (!handoff && releaseBlocked())) throw fail('有任务正在启动、停止或核对');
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
        if (!handoff && find(task.id)?.resume?.verificationPending) throw fail('暂停时新增的外部操作结果待核对，发布已延后');
      }
      await writer.drain();
      if (hold !== job || (!handoff && (running.size || releaseBlocked()))) throw fail('后台任务暂停未获确认');
    } catch (error) {
      if (hold === job) await resumeRelease(job);
      throw error;
    }
  }
  // Recovery may interrupt active tasks or backfill missing threads. Only prune original terminal rows.
  const candidates = deferStart ? state.tasks.filter(task => terminalStates.has(task.state)
    && task.kind !== 'external' && typeof task.runtime?.threadId === 'string' && task.runtime.threadId.trim())
    .map(task => [task.id, task.runtime.threadId]) : [];
  await mutate(data => recoverTasks(data, Date.parse(now()), recoverDelivery));
  // Backfill each old assignment once, without scheduling another provider request.
  if (prepareTask) for (const task of state.tasks) {
    if (task.kind !== 'assistant' || task.runtime.threadId) continue;
    try {
      await mutate(data => prepareTask(requireTask(data, task.id), task.parentTaskId && requireTask(data, task.parentTaskId)));
    } catch (error) {
      log({event:'task_thread_restore_failed', taskId:task.id, error:error.message});
    }
  }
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
  const recover = () => {
    for (const task of state.tasks) if (task.state === 'paused' && task.resume?.verificationPending)
      void verifyPaused(task).catch(() => emit({ event: 'task_reconciliation_required', taskId: task.id }));
    if (closed || !state.tasks.some(task => task.state === 'needs-reconciliation')) return;
    void mutate(data => {
      data.tasks.forEach(reconcileState);
    }).then(schedule).catch(error => emit({ event: 'task_recovery_failed', code: error.code || 'unknown' }));
  };
  let recoveryTimer;
  const start = async threadIds => {
    if (recoveryTimer || closed) return;
    if (threadIds) {
      const removed = new Set(candidates.filter(([, threadId]) => !threadIds.has(threadId)).map(([id]) => id));
      if (removed.size) await mutate(data => {
        data.tasks = data.tasks.filter(task => !removed.has(task.id));
        data.deliveries = data.deliveries.filter(item => !removed.has(item.taskId));
      });
    }
    candidates.length = 0;
    recoveryTimer = setInterval(recover, recoveryIntervalMs);
    recoveryTimer.unref?.();
    schedule();
  };
  if (!deferStart) await start();
  return {
    start, releaseHold: () => hold, releaseBlocked, pauseRelease, resumeRelease,
    releaseTurns: () => copy(state.tasks.filter(eligible).map(task => task.runtime)),
    enqueue, delegate, waitForStart, recordInput, recordProgress, acceptInput, cancelInput, linkInput, attributeFollowup, cancel,
    onTaskCommit: notify => {commitListeners.add(notify);return ()=>commitListeners.delete(notify);},
    deletionGuard(threadId) {
      const tasks = state.tasks.filter(t => t.kind !== 'external' &&
        (t.runtime?.threadId === threadId || t.source?.threadId === threadId || t.assistantFollowup?.source?.threadId === threadId));
      const ids = new Set(tasks.map(t => t.id));
      return {
        ids,
        // A terminal employee task can retain an old accepted input with no turn.
        // Live submissions and pending queue items are checked at the thread lock.
        unfinished: tasks.some(t => !terminalStates.has(t.state)) ||
          state.tasks.some(t => ids.has(t.parentTaskId) && !terminalStates.has(t.state)),
        pending: state.deliveries.some(d => {
          if (!ids.has(d.taskId) || d.state === 'delivered') return false;
          const t = find(d.taskId);
          // A stop notice is not an undelivered work product. Its durable task
          // and queue entry survive chat deletion and keep their own receipt.
          return !(t.runtime?.threadId === threadId && t.cancelRequested &&
            t.state === 'interrupted' && !t.result && t.source?.threadId !== threadId);
        }),
        protected: tasks.some(t => t.source?.roomId || t.artifacts?.length),
      };
    },
    summaries, tasksForThread, creatorForThread, backgroundForThread, hasFollowup,
    pendingFollowups: () => copy(state.tasks.filter(task => task.background && task.kind !== 'followup'
      && task.runtime.threadId && !task.cancelRequested && task.inputs?.some(pendingFollowup))),
    children: id => taskTree().directChildren(id),
    hasChildren: id => taskTree().hasChildren(id),
    descendants: (roots, includeResults) => taskTree().descendants(roots, includeResults),
    list: () => copy(state.tasks), deliveries: () => copy(state.deliveries), get: id => copy(find(id)),
    hasPendingWork: () => state.tasks.some(task => !terminalStates.has(task.state)),
    confirmLateDelivery,
    retryDelivery: async id => { await mutate(data => {
      const delivery = data.deliveries.find(item => item.id === id);
      if (!delivery) throw fail('结果通知不存在', 404);
      if (delivery.state === 'failed') { delivery.state = 'pending'; delivery.retryRequested = true; }
    }); schedule(); },
    reconcile: async id => {
      const paused = find(id);
      if (paused?.state === 'paused' && paused.resume?.verificationPending) return verifyPaused(paused);
      await mutate(data => reconcileState(requireTask(data, id)));
      schedule();
    },
    // Detach without cancelling native work: the next instance must observe its authoritative state.
    close: async () => { closed = true; clearInterval(recoveryTimer); await runtime.detach?.(); await writer.drain(); await Promise.allSettled([...notifications]); await writer.drain(); },
  };
}
