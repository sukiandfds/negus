// App-server and multi-agent execution streams use the same terminal phases.
// Keep this contract in one place so a new terminal state cannot leave one
// surface polling forever while the other considers it finished.
export const turnOutcomes = new Set(["completed", "failed", "interrupted"]);
export const terminalPhases = new Set([...turnOutcomes, "systemError"]);
export const waitingPhaseFor = method => method?.endsWith("/requestApproval") ? "waitingOnApproval"
  : method === "item/tool/requestUserInput" ? "waitingOnUserInput" : "";
export const startTurn = (client, params, ...options) => client.request("turn/start", params, ...options);
export const steerTurn = async (client, params, expectedTurnId, { latency, publicThreadId = params.threadId } = {}) => {
  if (!expectedTurnId) throw Object.assign(new Error("缺少要插入的轮次编号"), { statusCode: 409 });
  const submission = params.clientUserMessageId;
  const release = () => latency?.resolveSteer?.(publicThreadId,expectedTurnId,submission,false);
  if (submission) {
    latency?.noteSteer?.(publicThreadId,expectedTurnId,submission);
    latency?.markOperation(publicThreadId,submission,"dispatch");
  }
  try {
    return await client.request("turn/steer", { ...params, expectedTurnId }, { onNativeRejected:release });
  } catch (error) {
    const rejected = error.nativeRejectedMethod === "turn/steer"
      || (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408);
    if (rejected) release();
    else if (submission) {
      latency?.markOperation(publicThreadId,submission,"steer_unconfirmed");
      error.uncertainSteer = { turnId:expectedTurnId };
    }
    throw error;
  }
};
export const interruptTurn = (client, threadId, turnId) => client.request("turn/interrupt", { threadId, turnId });

export function threadPhase(status) {
  if (status?.type !== "active") return status?.type === "idle" || status?.type === "systemError" ? status.type : "unknown";
  return ["waitingOnApproval", "waitingOnUserInput"].find(phase => status.activeFlags?.includes(phase)) || "working";
}

export const turnCompletion = (turn, fallback = "completed") => ({
  status: turn?.status || fallback, error: turn?.error?.message || "",
});

export const startConversationThread = (client, params) => client.request("thread/start", params);
export const resumeConversationThread = (client, params) =>
  client.request("thread/resume", { persistExtendedHistory: true, ...params });

export const publicUserInputRequest = (message) => {
  if (!message || message.method !== "item/tool/requestUserInput") return null;
  const params = message.params || {};
  return {
    requestId: message.id,
    threadId: String(params.threadId || ""),
    turnId: String(params.turnId || ""),
    itemId: String(params.itemId || ""),
    isBlocking: params.isBlocking !== false,
    questions: (Array.isArray(params.questions) ? params.questions : []).slice(0, 3).map((question) => ({
      id: String(question?.id || ""),
      header: String(question?.header || "").slice(0, 120),
      question: String(question?.question || "").slice(0, 4000),
      isOther: question?.isOther === true,
      isSecret: question?.isSecret === true,
      options: Array.isArray(question?.options) ? question.options.slice(0, 20).map((option) => ({
        label: String(option?.label || "").slice(0, 240),
        description: String(option?.description || "").slice(0, 1000),
      })) : null,
    })).filter((question) => question.id && question.question),
  };
};
