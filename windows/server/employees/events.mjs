import { clean } from "../models/model-provider-config.mjs";
import { bufferEarlyEvent, turnIdFromMessage } from "../execution/early-events.mjs";
import { turnCompletion, waitingPhaseFor } from "../execution/protocol.mjs";
import { nativeThreadId } from "./employee-model.mjs";
import { textFromItem } from "../conversations/content-blocks.mjs";
import { isRestartContinuation } from "../conversations/message-identity.mjs";
import { updateTopicFromEvent } from "../status-panel/topics.mjs";
import { hasModelOutput, finalModelError, modelFailure } from "../models/model-execution-records.mjs";
import { publicMessage } from "./sessions.mjs";

export const idleStatus = (updatedAt = null) => ({
  phase: "idle", label: "等待任务", detail: "", active: false, turnId: "", updatedAt,
});
export const isWaiting = phase => phase === "waitingOnApproval" || phase === "waitingOnUserInput";

export function employeeEvents({
  registry, latency, conversationStore, execution, topicRecords, broadcast, onTurnCompleted, onContextProtocolMessage, records,
  defaultClient, threadClients, threadEmployees, nativeThreads, sendLocks, freshThreads,
}) {
  const clientSubscriptions = new Map();
  const statuses = new Map();
  let closed = false;

  // A dead app-server never sends turn/completed for the turns it was
  // running, so every active employee on that client is ended here.
  const handleClientExit = (runtimeClient) => {
    for (const [employeeId, status] of statuses) {
      if (!status.active) continue;
      const threadId = clean(registry.get(employeeId)?.mainThreadId, 120);
      const currentClient = threadClients.get(threadId) || defaultClient;
      if ((currentClient.nativeClient || currentClient) !== runtimeClient) continue;
      publishTurnCompletion({
        employeeId, threadId, turnId: clean(status.turnId, 160), status: "interrupted", error: "Codex 进程已退出",
      });
    }
  };

  const subscribeClient = (runtimeClient) => {
    if (!runtimeClient || clientSubscriptions.has(runtimeClient)) return;
    const unsubscribeProtocol = runtimeClient.subscribe(message => {
      // Settle execution before releasing a queue blocked on this turn.
      handleProtocolMessage(message);
      // The default client's bootstrap already forwards context events.
      if (runtimeClient !== defaultClient) {
        const publicMessage = publicProtocolMessage(message);
        const threadId = publicMessage?.params?.threadId;
        const method = publicMessage?.method;
        if (threadEmployees.has(threadId) && (method === "thread/compacted"
            || method === "turn/started"
            || (["item/started", "item/completed"].includes(method) && publicMessage.params.item?.type === "contextCompaction")
            || method === "turn/completed" || method === "error")) {
          onContextProtocolMessage?.(publicMessage);
        }
      }
    });
    const unsubscribeHealth = runtimeClient.subscribeHealth?.((event) => {
      if (event?.phase === "exited") handleClientExit(runtimeClient);
    });
    clientSubscriptions.set(runtimeClient, () => {
      unsubscribeProtocol?.();
      unsubscribeHealth?.();
    });
  };

  for (const employee of registry.list()) {
    statuses.set(employee.id, idleStatus(employee.updatedAt || null));
    const threadId = clean(employee.mainThreadId, 120);
    if (threadId) threadEmployees.set(threadId, employee.id);
    for (const id of employee.runtimeThreadIds || []) nativeThreads.set(id, employee.id);
  }

  // The employee's public thread stays stable across native runs.
  const publicThreadIdForNative = id => {
    const employeeId = nativeThreads.get(id) || threadEmployees.get(id);
    if (!employeeId) return id;
    const employee = registry.get(employeeId);
    return employee && nativeThreadId(employee) === id ? employee.mainThreadId : null;
  };

  const publicProtocolMessage = message => {
    const id = message?.params?.threadId;
    const publicId = publicThreadIdForNative(id);
    return publicId === id ? message : publicId
      ? { ...message, params: { ...message.params, threadId: publicId } } : null;
  };

  const statusFor = employeeId => statuses.get(employeeId) || idleStatus();

  const acceptsProtocolMessage = (message) => {
    const threadId = clean(message?.params?.threadId, 120);
    const employeeId = threadEmployees.get(threadId);
    if (!employeeId) return true;
    if (clean(registry.get(employeeId)?.mainThreadId, 120) !== threadId) return false;
    const method = message?.method || "";
    const turnId = turnIdFromMessage(message);
    const current = statusFor(employeeId);
    const submission = sendLocks.get(employeeId);
    if (method === "turn/completed") {
      if (!turnId) return submission?.requestMethod !== "turn/start" || Boolean(submission?.boundTurnId);
      return current.turnId === turnId;
    }
    if (method === "item/completed" && message.params?.item?.type !== "agentMessage") return true;
    if (method === "turn/started" || method === "item/agentMessage/delta" || method === "item/completed"
      || (turnId && (method.startsWith("item/") || method === "error"))) {
      return Boolean(turnId && current.active && current.turnId === turnId);
    }
    return true;
  };

  // Untagged completions can only be attributed to an already confirmed turn.
  const forwardToExecution = (message, threadId, turnId) => {
    const { method, params } = message;
    if (method === "turn/completed" && !turnIdFromMessage(message)) {
      if (!turnId) return;
      message = structuredClone(message);
      message.params.turnId = turnId;
      message.params.turn = { ...message.params.turn, id: turnId };
    }
    if (records && finalModelError(method, params)) {
      records.terminal(threadId, turnId, params.error, { failed: true });
      message = { ...message, params: { ...params, error: { message: modelFailure(params.error).reason } } };
    }
    execution?.handleProtocolMessage?.(message);
  };

  const publishStatus = (employeeId, patch = {}, syncExecution = true) => {
    const current = statusFor(employeeId);
    if (closed) return current;
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    statuses.set(employeeId, next);
    broadcast({
      type: "employee_status",
      employeeId,
      status: next,
    });
    const threadId = clean(registry.get(employeeId)?.mainThreadId, 120);
    if (syncExecution && threadId && execution?.publishStatus) {
      const { phase, label, detail, active, turnId } = next;
      execution.publishStatus(threadId, { phase, label, detail, active, turnId });
    }
    return next;
  };

  const publishTurnCompletion = ({ employeeId, threadId, turnId, status, error, modelError = error }, syncExecution = true) => {
    if (records?.terminal(threadId, turnId, modelError, { failed: status === 'failed' }) && status === 'failed')
      error = modelFailure(modelError).reason;
    publishStatus(employeeId, {
      phase: status === "failed" ? "failed" : status === "interrupted" ? "interrupted" : "idle",
      label: status === "failed" ? "执行失败" : status === "interrupted" ? "已中断" : "等待任务",
      detail: error,
      active: false,
      turnId: "",
    }, syncExecution);
    if (syncExecution) latency?.turn(threadId, turnId, "terminal", { status });
    const completion = { employeeId, threadId, turnId, status, error };
    broadcast({ type: "employee_turn_completed", ...completion });
    if (typeof onTurnCompleted === "function") {
      void Promise.resolve(sendLocks.get(employeeId)?.promise).catch(() => {}).then(() => onTurnCompleted(completion))
        .catch((cause) => console.warn(`[employee-runtime] completion listener failed: ${String(cause?.message || cause)}`));
    }
  };

  const completeItem = (employeeId, threadId, turnId, message) => {
    const { params } = message;
    const item = params.item;
    if (!item || !["userMessage", "agentMessage"].includes(item.type)) return;
    if (item.type === "userMessage" && isRestartContinuation(item)) return;
    if (item.type === "agentMessage" && item.phase && item.phase !== "final_answer") return;
    void conversationStore.recordRuntimeEvent(message).then(() => {
      execution?.publishThreadEvent?.(threadId, { type: "sessions_changed", threadId });
    }).catch(() => {});
    const text = textFromItem(item);
    if (!text.trim()) return;
    const role = item.type === "agentMessage" ? "assistant" : "user";
    broadcast({
      type: "employee_message_completed",
      employeeId,
      threadId,
      message: publicMessage({
        id: item.id || `${params.turnId || "turn"}:${role}:${text}`,
        role,
        text,
        turnId,
        itemId: item.id,
      }),
    });
  };

  const handleProtocolMessage = (message, alreadyPublic = false) => {
    if (!alreadyPublic) {
      message = publicProtocolMessage(message);
      if (message && latency && message.params?.threadId && sendLocks.size) message = { ...message, latencyAt:latency.now() };
    }
    if (!message) return;
    const threadId = clean(message?.params?.threadId, 120);
    const employeeId = threadEmployees.get(threadId);
    if (!employeeId) return;
    const params = message.params || {};
    const method = message.method || "";
    if (!alreadyPublic) updateTopicFromEvent(topicRecords, threadId, method, params);
    const initialStatus = statusFor(employeeId);
    const initialSubmission = sendLocks.get(employeeId);
    if (method === 'turn/started' && !initialStatus.active && !alreadyPublic
      && registry.get(employeeId)?.mainThreadId === threadId && params.turn?.id
      && execution?.canStartGoalTurn?.(threadId, params.turn.id)) {
      records?.startGoalTurn?.(threadId, params.turn.id, registry.require(employeeId));
      publishStatus(employeeId, { phase: 'working', label: '正在处理', detail: '', active: true, turnId: params.turn.id }, false);
    }
    if (bufferEarlyEvent(initialSubmission, initialStatus, threadId, message)) return;
    if (!acceptsProtocolMessage(message)) return;
    const current = statusFor(employeeId);
    const waitingPhase = waitingPhaseFor(method);
    let turnId = turnIdFromMessage(message);
    if (waitingPhase) {
      if (!turnId || !current.active || current.turnId !== turnId) return;
      if (current.phase !== waitingPhase && isWaiting(current.phase)) return;
    }
    if (method === "turn/completed" && !turnId) {
      if (!current.active) return;
      turnId = clean(current.turnId, 160);
    }
    if (hasModelOutput(method, params)) records?.recordOutput?.(threadId, turnId);
    forwardToExecution(message, threadId, turnId);
    // Execution callbacks may synchronously change the active turn.
    if (statusFor(employeeId) !== current && !acceptsProtocolMessage(message)) return;
    if (clean(registry.get(employeeId)?.mainThreadId, 120) !== threadId) return;
    if (method === "thread/goal/updated" || method === "thread/goal/cleared") {
      execution?.publishThreadEvent?.(threadId, { type: "goal_status", threadId, conversationId: registry.require(employeeId).conversationId, goal: params.goal || null });
      return;
    }

    if (method === "turn/started") {
      freshThreads.delete(threadId);
      return;
    }
    if (method === "turn/completed") {
      const { status, error } = turnCompletion(params.turn);
      publishTurnCompletion({ employeeId, threadId, turnId, status, error, modelError: params.turn?.error }, false);
      return;
    }
    if (method === "item/agentMessage/delta") {
      broadcast({
        type: "employee_assistant_delta",
        employeeId,
        threadId,
        turnId,
        itemId: clean(params.itemId || params.item?.id, 160),
        delta: String(params.delta || params.text || ""),
      });
      return;
    }
    if (method === "item/completed") return completeItem(employeeId, threadId, turnId, message);
    if (waitingPhase) {
      publishStatus(employeeId, {
        phase: waitingPhase,
        label: waitingPhase === "waitingOnApproval" ? "等待原生审批" : "等待补充信息",
        detail: "",
        active: true,
      }, false);
    }
  };

  subscribeClient(defaultClient);

  return {
    statusFor, publishStatus, subscribeClient, handleProtocolMessage,
    acceptsProtocolMessage, publicProtocolMessage, publicThreadIdForNative,
    hasActiveTurns: () => [...statuses.values()].some(status => status.active),
    get closed() { return closed; },
    close() {
      closed = true;
      for (const unsubscribe of clientSubscriptions.values()) unsubscribe?.();
      clientSubscriptions.clear();
    },
  };
}
