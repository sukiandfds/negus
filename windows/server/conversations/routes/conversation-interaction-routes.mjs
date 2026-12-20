import { invoke } from "../../external-assistant/invoke.mjs";
import { authorFor } from "../../external-assistant/messages.mjs";
import { publishSubmitted } from "../conversation-input.mjs";
import { resolveIncoming } from "../../media/cos-attachments.mjs";
import { readJson, sendJson } from "../../http/request-utils.mjs";

export const createConversationInteractionRoutes = ({ execution, latency, media, followUpQueue, publishThreadEvent, authorizeAgentThread, sessionSource, pendingQuestion, messageRoute, publicAttachment }) => {
  return async (request, response, url) => {
  if (url.pathname === "/api/session/user-input" && request.method === "GET") {
    const threadId = String(url.searchParams.get("threadId") || "").trim();
    const conversationId = String(url.searchParams.get("conversationId") || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    sendJson(response, { request: await pendingQuestion(sessionSource(binding), threadId) });
    return true;
  }
  if (url.pathname === "/api/session/user-input" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    const requestId = body.requestId;
    if (!threadId || (typeof requestId !== "string" && typeof requestId !== "number")) {
      sendJson(response, { error: "threadId and requestId are required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const source = sessionSource(binding);
    const publicRequest = await pendingQuestion(source, threadId);
    if (!publicRequest || String(publicRequest.requestId) !== String(requestId)) {
      sendJson(response, { error: "该互动请求已结束或不存在" }, 409);
      return true;
    }
    if (request.externalActor && (body.turnId !== publicRequest.turnId || publicRequest.questions.some(q=>q.isSecret))) {
      sendJson(response, { error: "当前问题需要本人回答或轮次已更新" }, 403);
      return true;
    }
    const rawAnswers = body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
      ? body.answers
      : {};
    const answers = {};
    for (const question of publicRequest.questions) {
      const values = rawAnswers[question.id]?.answers;
      if (!Array.isArray(values) || !values.length) {
        sendJson(response, { error: `请回答：${question.header || question.question}` }, 400);
        return true;
      }
      answers[question.id] = {
        answers: values.map((value) => String(value).trim()).filter(Boolean).slice(0, 20),
      };
      if (question.options?.length && !question.isOther &&
          answers[question.id].answers.some(value => !question.options.some(option => option.label === value))) {
        sendJson(response, { error: "请选择当前问题的有效选项" }, 400);
        return true;
      }
      if (!answers[question.id].answers.length) {
        sendJson(response, { error: `请回答：${question.header || question.question}` }, 400);
        return true;
      }
    }
    if (execution.getAsyncQuestion?.(threadId) === publicRequest) {
      if (request.externalActor && !request.submitAnswer) {
        sendJson(response, { error: '请从原对话或提问卡入口回答' }, 403);
        return true;
      }
      const text = publicRequest.questions.map(q => `${q.question}\n${answers[q.id].answers.join("、")}`).join("\n");
      const submissionId = `answer-${publicRequest.requestId}`;
      const receipt = request.externalActor
        ? await request.submitAnswer(text, submissionId)
        : await invoke(messageRoute, "/api/session/message", { externalActor: false,
            body: { threadId, conversationId, text, submissionId } });
      execution.resolveQuestion(threadId, publicRequest.requestId);
      latency?.turn(threadId,publicRequest.turnId,"question_resolved",{id:String(requestId)});
      sendJson(response, { ...receipt, threadId, requestId });
      return true;
    }
    await source.respondToUserInput(threadId, requestId, answers);
    execution.publishStatus?.(threadId, {
      phase: "working",
      label: "Codex 正在继续处理",
      detail: "",
      active: true,
      turnId: publicRequest.turnId,
    });
    latency?.turn(threadId,publicRequest.turnId,"question_resolved",{id:String(requestId)});
    publishThreadEvent(threadId, { type: "user_input_resolved", threadId, requestId });
    sendJson(response, { threadId, requestId, status: "submitted" });
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "GET") {
    const threadId = String(url.searchParams.get("threadId") || "").trim();
    const conversationId = String(url.searchParams.get("conversationId") || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const source = sessionSource(binding);
    const result = await source.getGoal(threadId);
    const completed = execution.completedGoal?.(threadId);
    sendJson(response, completed && !result.goal ? { ...result, completion: completed } : result);
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const source = sessionSource(binding);
    const goalAttachments = await resolveIncoming(media, body.attachmentIds);
    if (Array.isArray(body.attachmentIds) && goalAttachments.length !== new Set(body.attachmentIds).size) {
      sendJson(response, { error: "目标附件已失效，请重新上传" }, 400);
      return true;
    }
    const objectiveText = String(body.objective || "").trim();
    const objective = body.objective === undefined ? undefined : [
      objectiveText,
      ...goalAttachments.map((file) => file.mimeType?.startsWith("image/")
        ? "Referenced image files:\n- " + file.name + ": " + file.path
        : "Referenced pasted text files:\n- pasted text file: " + file.path + ". Read this file before continuing."),
    ].filter(Boolean).join("\n\n");
    const status = body.status === undefined ? undefined : String(body.status || "").trim();
    const tokenBudget = body.tokenBudget === undefined || body.tokenBudget === null
      ? undefined
      : Number(body.tokenBudget);
    if (objective !== undefined && (!objective || objective.length > 1000000)) {
      sendJson(response, { error: "objective must contain 1 to 1000000 characters" }, 400);
      return true;
    }
    if (status !== undefined && !["active", "paused", "complete"].includes(status)) {
      sendJson(response, { error: "invalid goal status" }, 400);
      return true;
    }
    if (tokenBudget !== undefined && (!Number.isSafeInteger(tokenBudget) || tokenBudget <= 0)) {
      sendJson(response, { error: "tokenBudget must be a positive integer" }, 400);
      return true;
    }
    const result = await followUpQueue.withThreadLock(threadId, async () => {
      if (objective && body.createOnly) {
        const { goal } = await source.getGoal(threadId);
        if (goal && goal.status !== "complete") return { confirmReplacement: true };
      }
      try {
        const updated = await source.setGoal(threadId, { objective, status, tokenBudget });
        execution.rememberGoal?.(threadId, updated.goal);
        return updated;
      } catch (error) {
        // Only expose fixed messages. Native errors can contain private runtime details.
        if (/timeout|timed out|超时/i.test(error?.message)) {
          return { error: "目标保存超时，请刷新目标状态后再决定是否重试" };
        }
        if (objective === undefined) {
          // Verify the missing goal independently of native error wording.
          try {
            const { goal } = await source.getGoal(threadId, { timeoutMs: 500 });
            if (goal === null) return { error: "当前对话没有目标，请先设置目标" };
          } catch {
            return { error: "目标更新失败，读取当前目标也失败了，请刷新对话后重试" };
          }
        }
        return { error: "目标保存失败，请刷新目标状态后重试" };
      }
    });
    if (result.error) {
      sendJson(response, { error: result.error }, 409);
      return true;
    }
    if (!result.confirmReplacement && objective !== undefined && body.submissionId) {
      const submissionId = String(body.submissionId);
      const createdAt = new Date().toISOString();
      const author = request.externalActor ? authorFor(request.externalActor) : {};
      const message = { ...author, id: `goal:${submissionId}`, role: "user", text: "/goal " + objectiveText,
        submissionId, createdAt, serverTimestamp: true, source: "native-goal",
        blocks: [{ id: `goal:${submissionId}:text`, type: "markdown", text: "/goal " + objectiveText },
          ...goalAttachments.map(file => ({ id: file.id, type: file.mimeType?.startsWith("image/") ? "image" : "file", source: file.url, file: publicAttachment(file) }))] };
      execution.recordMessage?.(threadId, message);
      publishSubmitted(publishThreadEvent, { ...author, threadId, submissionId, messageId: message.id,
        text: message.text, attachments: goalAttachments.map(publicAttachment), createdAt });
      publishThreadEvent(threadId, { type: "sessions_changed", threadId });
    }
    sendJson(response, result);
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "DELETE") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const source = sessionSource(binding);
    const cleared = await followUpQueue.withThreadLock(threadId, async () => {
      if (body.completion) {
        const { goal } = await source.getGoal(threadId);
        const completed = goal || execution.completedGoal?.(threadId);
        if (completed?.status !== "complete" || completed.createdAt !== body.completion.createdAt
          || completed.updatedAt !== body.completion.updatedAt) return false;
        if (body.preserveCompletion) execution.rememberGoal?.(threadId, completed);
        if (goal) await source.clearGoal(threadId);
      } else await source.clearGoal(threadId);
      if (!body.preserveCompletion) {
        execution.rememberGoal?.(threadId, null);
        publishThreadEvent(threadId, { type: "goal_status", threadId, goal: null });
      }
      return true;
    });
    if (!cleared) sendJson(response, { error: "目标状态已变化，请刷新后重试" }, 409);
    else sendJson(response, { threadId, goal: null });
    return true;
  }
  return false;
  };
};
