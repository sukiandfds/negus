import { isReasoningEffort } from '../../models/reasoning-efforts.mjs';
import { readJson, sendJson } from "../../http/request-utils.mjs";

export const createConversationSettingsRoutes = ({ conversations, execution, followUpQueue, publishThreadEvent, contextManagement, employeeRuntime, modelProviders, authorizeAgentThread, isEmployeeDirectBinding, sessionSource }) => {
  return async (request, response, url) => {
  if (url.pathname === "/api/models" && request.method === "GET") {
    const refreshProvider = url.searchParams.get("refreshProvider");
    if (refreshProvider && modelProviders) await modelProviders.refreshProviderModels(refreshProvider);
    sendJson(response, await conversations.listModels());
    return true;
  }
  if (url.pathname === "/api/session/model" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    const model = String(body.model || "").trim();
    if (!threadId || !model) {
      sendJson(response, { error: "threadId and model are required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const update = async () => {
      if (execution.getStatus(threadId).active) {
        throw Object.assign(Error("当前任务运行中，请在完成后切换模型"), { statusCode: 409 });
      }
      const direct = isEmployeeDirectBinding(binding);
      const selection = id => direct ? employeeRuntime.getModelSelection(binding.agentId) : conversations.getModelSelection(id);
      const modelChange = request.modelChange && { ...request.modelChange, threadId, previous: (await selection(threadId)).current };
      const settings = { model, modelProviderId: body.modelProviderId };
      if (typeof body.reasoningEffort === "string") settings.reasoningEffort = body.reasoningEffort;
      let result;
      if (direct) {
        const { employee } = await employeeRuntime.updateModelSettings(binding.agentId, settings, { modelChange });
        result = { model: employee.model || model, modelProvider: employee.modelProviderId || "current",
          reasoningEffort: employee.reasoningEffort || "" };
      } else {
        result = await conversations.updateModel(threadId, model, {
          ...settings, modelChange, allowProviderSwitch: binding?.conversationKind !== "task",
          continueSubmission: !binding && typeof body.continueSubmission === "string" ? body.continueSubmission.slice(0, 120) : "",
        });
      }
      const selectedId = result.threadId || threadId;
      publishThreadEvent(selectedId, { type: "sessions_changed", threadId: selectedId });
      if (modelChange) {
        const selected = await selection(selectedId);
        const pending = Object.keys(selected.next).some(key => selected.current[key] !== selected.next[key]);
        const state = pending ? "pending_application" : "applied";
        await modelProviders.modelEvents.record({ ...modelChange, threadId: selectedId, next: selected.next }, state);
        return { ...selected, state };
      }
      return result;
    };
    sendJson(response, await followUpQueue.withThreadLock(threadId, update));
    return true;
  }
  if (url.pathname === "/api/session/reasoning-effort" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    const reasoningEffort = String(body.reasoningEffort || "").trim();
    if (!threadId || !reasoningEffort || !isReasoningEffort(reasoningEffort)) {
      sendJson(response, { error: "threadId and reasoningEffort are required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    if (execution.getStatus(threadId).active) {
      sendJson(response, { error: "当前任务运行中，请在完成后调整推理强度" }, 409);
      return true;
    }
    if (isEmployeeDirectBinding(binding)) {
      const result = await employeeRuntime.updateModelSettings(binding.agentId, { reasoningEffort });
      sendJson(response, {
        model: result.employee.model || "",
        modelProvider: result.employee.modelProviderId || "current",
        reasoningEffort: result.employee.reasoningEffort || reasoningEffort,
      });
      return true;
    }
    sendJson(response, await conversations.updateReasoningEffort(threadId, reasoningEffort));
    return true;
  }
  if (url.pathname === "/api/session/context" && request.method === "GET") {
    const threadId = url.searchParams.get("threadId") || "";
    const conversationId = url.searchParams.get("conversationId") || "";
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    await authorizeAgentThread({ threadId, conversationId });
    sendJson(response, await contextManagement.load(threadId));
    return true;
  }
  if (url.pathname === "/api/session/context/settings" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    await authorizeAgentThread({ threadId, conversationId });
    const threshold = body.autoCompactThreshold === null ? null : Number(body.autoCompactThreshold);
    sendJson(response, await contextManagement.setThreshold(threadId, threshold));
    return true;
  }
  if (url.pathname === "/api/session/context/compact" && request.method === "POST") {
    const body = await readJson(request);
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    await authorizeAgentThread({ threadId, conversationId });
    sendJson(response, await contextManagement.requestCompaction(threadId), 202);
    return true;
  }
  if (url.pathname === "/api/execution-status") {
    const threadId = url.searchParams.get("threadId") || "";
    const conversationId = url.searchParams.get("conversationId") || "";
    if (!threadId) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const binding = await authorizeAgentThread({ threadId, conversationId });
    const current = execution.getStatus(threadId);
    if (current.active && url.searchParams.get("reconcile") === "1") {
      try {
        execution.reconcile(threadId, await sessionSource(binding).getThreadStatus(threadId));
      } catch {
        execution.reconcile(threadId, null);
      }
    }
    sendJson(response, execution.getStatus(threadId));
    return true;
  }
  return false;
  };
};
