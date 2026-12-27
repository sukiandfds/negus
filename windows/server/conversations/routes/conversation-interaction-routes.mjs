import { quotedReply } from "../content-preview.mjs";
import { publishSubmitted, acceptedInputEvent } from "../conversation-input.mjs";
import { invoke } from "../../external-assistant/invoke.mjs";
import { authorFor } from "../../external-assistant/messages.mjs";
import { createHash, randomUUID } from "node:crypto";
import { readSubmissionModelSettings } from "../submission-model-settings.mjs";
import { submitGoal } from "../../goals/submit-goal.mjs";
import { resolveIncoming } from "../../media/cos-attachments.mjs";
import { readJson, requireThreadScope, sendJson } from "../../http/request-utils.mjs";

export const createConversationInteractionRoutes = ({ execution, latency, media, followUpQueue, publishThreadEvent, authorizeAgentThread, isEmployeeDirectBinding, sessionSource, pendingQuestion, messageRoute, publicAttachment }) => {
  return async (request, response, url) => {
  if (url.pathname === "/api/session/user-input" && request.method === "GET") {
    const scope = requireThreadScope(url.searchParams, response);
    if (!scope) return true;
    const { threadId } = scope;
    const binding = await authorizeAgentThread(scope);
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
    if ((body.turnId != null && body.turnId !== publicRequest.turnId)
        || (request.externalActor && (!body.turnId || publicRequest.required))) {
      sendJson(response, { error: "当前问题需要本人回答或轮次已更新" }, 403);
      return true;
    }
    if (body.editing === true) {
      const updated = execution.questions?.touch(publicRequest);
      sendJson(response, updated ? {expiresAt:publicRequest.expiresAt} : {error:"问题已结束或正在提交"}, updated ? 200 : 409);
      return true;
    }
    const ordinary = !publicRequest.required && (!binding || binding.conversationKind === "direct");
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
        answers: values.map(value => ordinary ? String(value) : String(value).trim()).filter(value => value.trim()).slice(0, 20),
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
    const submit = async (sync, native) => {
      const author = ordinary && isEmployeeDirectBinding(binding)
        ? source.employeeName(binding.agentId) : "Negus 助手";
      const text = publicRequest.questions.map(q => {
        const value = answers[q.id].answers.join("、");
        if (!ordinary) return q.question + "\n" + value;
        return quotedReply({authorName:author, text:q.question}, value);
      }).join(ordinary ? "\n\n" : "\n");
      const answerTurnId = ordinary ? publicRequest.turnId : undefined;
      const submissionId = ordinary ? "answer-" + createHash("sha256")
        .update(JSON.stringify([threadId, answerTurnId, String(requestId)])).digest("hex") : "answer-" + requestId;
      if (!sync) {
        if (request.externalActor && !request.submitAnswer)
          throw Object.assign(new Error("请从原对话或提问卡入口回答"), {statusCode:403});
        return request.externalActor
          ? request.submitAnswer(text, submissionId, answerTurnId)
          : invoke(messageRoute, "/api/session/message", { externalActor:false, answerTurnId,
              body:{threadId, conversationId, text, submissionId} });
      }
      if (native) await native.answer(answers);
      else await source.respondToUserInput(threadId, requestId, answers);
      if (ordinary) {
        // Native synchronous replies have no userMessage in the rollout.
        const id = submissionId;
        const createdAt = new Date().toISOString();
        const actor = request.externalActor ? authorFor(request.externalActor) : {};
        execution.recordMessage(threadId, { ...actor, id, submissionId, role:"user", text, createdAt,
          turnId: publicRequest.turnId, serverTimestamp:true, source:"native-answer",
          blocks:[{id:id + ":text", type:"markdown", text}] });
        publishThreadEvent(threadId, acceptedInputEvent(threadId, submissionId, publicRequest.turnId));
        publishSubmitted(publishThreadEvent, { ...actor, threadId, submissionId, messageId:id, text, attachments:[], createdAt });
      }
      execution.publishStatus?.(threadId, {
        phase:"working", label:"Codex 正在继续处理", detail:"", active:true, turnId:publicRequest.turnId,
      });
      if (!execution.questions) publishThreadEvent(threadId, {type:"user_input_resolved", threadId, requestId});
      return {status:"submitted"};
    };
    const receipt = execution.questions
      ? await execution.questions.answer(publicRequest, submit)
      : await submit(true);
    latency?.turn(threadId,publicRequest.turnId,"question_resolved",{id:String(requestId)});
    sendJson(response, {...receipt, threadId, requestId});
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "GET") {
    const scope = requireThreadScope(url.searchParams, response);
    if (!scope) return true;
    const { threadId } = scope;
    const binding = await authorizeAgentThread(scope);
    const source = sessionSource(binding);
    const result = await source.getGoal(threadId);
    const completed = execution.completedGoal?.(threadId);
    sendJson(response, completed && !result.goal ? { ...result, completion: completed } : result);
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "POST") {
    const body = await readJson(request);
    const scope = requireThreadScope(body, response);
    if (!scope) return true;
    const { threadId } = scope;
    const binding = await authorizeAgentThread(scope);
    const source = sessionSource(binding);
    const goalAttachments = await resolveIncoming(media, body.attachmentIds);
    if (Array.isArray(body.attachmentIds) && goalAttachments.length !== new Set(body.attachmentIds).size) {
      sendJson(response, { error: "目标附件已失效，请重新上传" }, 400);
      return true;
    }
    const objective = body.objective === undefined ? undefined : String(body.objective || "").trim();
    const status = body.status === undefined ? undefined : String(body.status || "").trim();
    const tokenBudget = body.tokenBudget === undefined || body.tokenBudget === null
      ? undefined
      : Number(body.tokenBudget);
    if (objective !== undefined && ((!objective && !goalAttachments.length) || objective.length > 1000000)) {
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
      if (objective !== undefined && body.createOnly) {
        const { goal } = await source.getGoal(threadId);
        if (goal && goal.status !== "complete") return { confirmReplacement: true };
      }
      const activating = status !== "paused" && status !== "complete" && (objective !== undefined || status === "active");
      const queued = activating && (followUpQueue.isCompacting?.(threadId) || body.queue === true);
      const submissionId = String(body.submissionId || (queued || body.modelSettings ? randomUUID() : ""));
      const input = {
        threadId, submissionId, text: objective === undefined ? "/goal" : "/goal " + objective,
        attachmentIds: goalAttachments.map(file => file.id), attachments: goalAttachments.map(publicAttachment),
        modelSettings: activating ? readSubmissionModelSettings(body.modelSettings) : undefined,
        goalRequest: { hasObjective: objective !== undefined, status, tokenBudget, createOnly: body.createOnly,
          transcript: Boolean(body.submissionId),
          author: request.externalActor ? authorFor(request.externalActor) : {} },
      };
      if (queued) {
        const item = await followUpQueue.enqueue({ ...input, explicit: true });
        return { queued: { id: item.id, submissionId: item.submissionId, state: item.state } };
      }
      if (status || objective !== undefined) followUpQueue.cancelGoalContinuation?.(threadId, status === "paused" || status === "complete");
      try {
        const employee = isEmployeeDirectBinding(binding) ? { id: binding.agentId, runtime: source } : null;
        return await submitGoal({ source, employee, execution, publishThreadEvent }, input, goalAttachments);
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
    sendJson(response, result);
    return true;
  }
  if (url.pathname === "/api/session/goal" && request.method === "DELETE") {
    const body = await readJson(request);
    const scope = requireThreadScope(body, response);
    if (!scope) return true;
    const { threadId } = scope;
    const binding = await authorizeAgentThread(scope);
    const source = sessionSource(binding);
    const cleared = await followUpQueue.withThreadLock(threadId, async () => {
      if (!body.completion) followUpQueue.cancelGoalContinuation?.(threadId, true);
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
