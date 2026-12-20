import { updateTopicFromEvent } from "../status-panel/topics.mjs";

export function monitorNativeRuns({
  client, supervision, publicThreadIdForNative, onProtocolMessage, onHealthState, topics, applyInitialTopicTitle,
}) {
  const activeRuns = new Map();
  const monitorIntervalMs = supervision.intervalMs ?? 5000;
  const staleAfterMs = supervision.staleAfterMs ?? 30000;
  const finalizingAfterMs = supervision.finalizingAfterMs ?? 10000;
  const retryAfterMs = supervision.retryAfterMs ?? 10000;
  let monitorBusy = false;

  const trackRun = (threadId, method, params) => {
    const current = activeRuns.get(threadId);
    const eventTurnId = String(params.turnId || params.turn?.id || params.item?.turnId || params.item?.turn?.id || "");
    const status = method === "thread/status/changed" && params.status?.type;
    // A goal continuation may start with just an unscoped active notification.
    const started = method === "turn/started";
    if (started || (status === "active" && !current?.turnId)) {
      activeRuns.set(threadId, {
        turnId: started ? eventTurnId || current?.turnId || "" : "",
        lastEventAt: Date.now(),
        nextProbeAt: 0,
        finalAnswerCompleted: false,
      });
      return;
    }
    // Late or unscoped events must not end a newer identified turn.
    if (!current || (current.turnId && eventTurnId && current.turnId !== eventTurnId)) return;
    if (method === "turn/completed" || status === "idle") {
      if (!current.turnId || (method === "turn/completed" && eventTurnId === current.turnId)) activeRuns.delete(threadId);
      return;
    }
    const finalAnswer = method === "item/completed" && params.item?.type === "agentMessage"
      && params.item?.phase !== "commentary";
    activeRuns.set(threadId, {
      turnId: current.turnId || eventTurnId,
      lastEventAt: Date.now(),
      nextProbeAt: 0,
      finalAnswerCompleted: current.finalAnswerCompleted || finalAnswer,
    });
  };

  const handleProtocolMessage = (message) => {
    const { method, params = {} } = message || {};
    const threadId = params.threadId;
    const topicUpdate = updateTopicFromEvent(topics, publicThreadIdForNative(threadId), method, params);
    if (method === 'turn/completed' && threadId && topicUpdate?.then)
      void topicUpdate.then(() => applyInitialTopicTitle(threadId));
    if (threadId) trackRun(threadId, method, params);
    onProtocolMessage?.(message);
  };

  // Once the app-server process is gone or replaced, every turn it was
  // running is lost, not only the one whose health check noticed it.
  const processLostPhases = new Set(["recovered", "failed", "exited"]);

  const reportHealth = event => {
    const id = publicThreadIdForNative(event.threadId);
    if (event.threadId && !id) return;
    onHealthState?.(id === event.threadId ? event : { ...event, threadId: id });
  };
  const handleHealthState = (event) => {
    if (!processLostPhases.has(event?.phase)) {
      reportHealth(event);
      return;
    }
    const threadIds = new Set([...activeRuns.keys(), event.threadId].filter(Boolean));
    activeRuns.clear();
    for (const threadId of threadIds) reportHealth({ ...event, threadId });
  };

  const unsubscribe = client.subscribe(handleProtocolMessage);
  const unsubscribeHealth = client.subscribeHealth?.(handleHealthState) || (() => {});

  const monitorActiveRuns = async () => {
    if (monitorBusy || !client.probe || activeRuns.size === 0) return;
    monitorBusy = true;
    try {
      const now = Date.now();
      for (const [threadId, run] of activeRuns) {
        const staleMs = run.finalAnswerCompleted ? finalizingAfterMs : staleAfterMs;
        if (now - run.lastEventAt < staleMs || now < (run.nextProbeAt || 0)) continue;
        run.nextProbeAt = now + retryAfterMs;
        try {
          const result = await client.probe(
            "thread/read",
            { threadId, includeTurns: false },
            { timeoutMs: 5000, threadId },
          );
          const status = result.thread?.status || null;
          reportHealth({
            phase: "authoritative",
            threadId,
            status,
            finalAnswerCompleted: Boolean(run.finalAnswerCompleted),
          });
          if (status?.type === "idle") activeRuns.delete(threadId);
        } catch {
          // The client emits checking/recovery events and owns the restart policy.
        }
      }
    } finally {
      monitorBusy = false;
    }
  };

  const monitorTimer = client.probe
    ? setInterval(() => void monitorActiveRuns(), monitorIntervalMs)
    : null;
  monitorTimer?.unref?.();

  return () => {
    if (monitorTimer) clearInterval(monitorTimer);
    unsubscribe();
    unsubscribeHealth();
  };
}
