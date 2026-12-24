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
  const params = message?.params || {};
  const item = params.item;
  const asyncCard = message?.method === "item/completed" && item?.type === "agentMessage"
    && item.delivery === "async" && item.id && params.turnId;
  if (!asyncCard && message?.method !== "item/tool/requestUserInput") return null;
  const source = asyncCard ? item.questions : params.questions;
  const questions = (Array.isArray(source) ? source : []).slice(0, 3).map((q, index) => ({
    id: asyncCard ? 'q' + (index + 1) : String(q?.id || ""),
    header: String(q?.header || "").slice(0, 120),
    question: String((asyncCard ? q?.title : q?.question) || "").slice(0, 4000),
    isOther: Boolean(asyncCard) || q?.isOther === true,
    isSecret: q?.isSecret === true,
    options: Array.isArray(q?.options) ? q.options.slice(0, 20).map(option => ({
      label: String((typeof option === 'string' ? option : option?.label) || "").slice(0, 240),
      description: String(option?.description || "").slice(0, 1000),
    })).filter(option => option.label) : null,
  })).filter(q => q.id && q.question);
  if (!questions.length) return null;
  const required = [params, item, ...source.slice(0,3)].some(q =>
    q?.isSecret || q?.isRequired || q?.required || q?.requiresAuthorization || q?.requiresApproval);
  return {
    ...(required ? {required:true} : {}),
    requestId: asyncCard ? item.id : message.id,
    threadId: String(params.threadId || ""), turnId: String(params.turnId || ""),
    itemId: String((asyncCard ? item.id : params.itemId) || ""),
    isBlocking: !asyncCard && params.isBlocking !== false, questions,
  };
};
