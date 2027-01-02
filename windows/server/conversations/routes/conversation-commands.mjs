import { deleteSessions } from '../session-deletion.mjs';
import { creatorFor } from '../../external-assistant/messages.mjs';
import { qualifyModel } from "../../models/provider-sessions.mjs";
import { roomTranscript, withCopyHistory } from '../conversation-copy.mjs';
import { readJson, sendJson } from "../../http/request-utils.mjs";

const commands = new Set(["delete", "name", "review", "revert", "copy", "fork", "provider-copy", "archive", "unarchive"]
  .map(name => "/api/session/" + name));

export function createConversationCommands(options) {
  const { projectRoot, museMessages, conversations, execution, publishThreadEvent, submissionStore, followUpQueue,
  employeeRuntime, roomDirectory, authorizeAgentThread, isEmployeeDirectBinding } = options;
  const providerCopies = new Map();
  const changed = threadId => publishThreadEvent(threadId, { type: "sessions_changed", threadId });
  return async (request, response, url) => {
    if (request.method !== "POST" || !commands.has(url.pathname)) return false;
    const body = await readJson(request);
    if (url.pathname === '/api/session/delete') {
      const targets = body.targets;
      if (body.permanent !== true || !Array.isArray(targets) || !targets.length || targets.length > 100 ||
          (body.stopTurnId !== undefined && (targets.length !== 1 || typeof body.stopTurnId !== 'string' || !body.stopTurnId.trim())) ||
          targets.some(t => typeof t?.threadId !== 'string' || !t.threadId) ||
          new Set(targets.map(t=>t.threadId)).size !== targets.length) {
        sendJson(response,{error:'请指定 1 至 100 个不同的对话并确认永久删除'},400);
      } else sendJson(response,await deleteSessions(options, targets, body.stopTurnId, request.externalActor ? {id:"external:"+request.externalActor,name:request.externalActor} : {id:"user",name:"我"}));
      return true;
    }
    const threadId = String(body.threadId || "").trim();
    const conversationId = String(body.conversationId || "").trim();
    if (!threadId && ["/api/session/review", "/api/session/archive", "/api/session/unarchive"].includes(url.pathname)) {
      sendJson(response, { error: "threadId is required" }, 400);
      return true;
    }
    const creator = creatorFor(request.externalActor);
    const attribution = request.externalActor ? [creator] : [];
    const hasExternal = () => museMessages?.hasExternalHistory(threadId);
    const history = employee => page => employee
      ? employeeRuntime.readSession(employee,page) : conversations.findSession(threadId,'all',page);
    // Native rollouts omit the submitting assistant's identity. Freeze the attributed transcript.
    async function transcript(binding, lastTurnId) {
      const employee = isEmployeeDirectBinding(binding) && binding.agentId;
      const source = await (employee ? employeeRuntime.copyHistory(employee) : conversations.copyHistory(threadId));
      if (!hasExternal()) return source;
      const session = await museMessages.read(threadId,{readOnly:true},history(employee));
      const cwd = session.cwd || source?.cwd;
      if (!cwd) throw Object.assign(Error('未找到会话所属项目'),{statusCode:409});
      const rows = session.messages.filter(m => m.role === 'user' || m.role === 'assistant');
      const end = lastTurnId ? rows.findLastIndex(m => m.turnId === lastTurnId) + 1 : rows.length;
      if (lastTurnId && !end) throw Object.assign(Error('请选择已有轮次'),{statusCode:409});
      return {cwd,title:session.title || source?.title || source?.name,messages:rows.slice(0,end)};
    }
    const transfer = async (model,settings,snapshot) => {
      if (!snapshot) return conversations.createFromProvider(threadId,model,settings);
      return withCopyHistory(snapshot,snapshot.cwd,(id,history) =>
        conversations.createFromProvider(threadId,model,settings,{...history,threadId:id}));
    };
    const authorize = (allowGroup = false) => authorizeAgentThread({ threadId, conversationId, allowGroup });
    if (url.pathname === "/api/session/name") {
      const name = String(body.name || "").trim();
      if (!threadId || !name) {
        sendJson(response, { error: "threadId and name are required" }, 400);
        return true;
      }
      const binding = await authorize();
      if (name.length > 120) {
        sendJson(response, { error: "name is too long" }, 413);
        return true;
      }
      const session = isEmployeeDirectBinding(binding)
        ? await employeeRuntime.renameSession(binding.agentId, name)
        : await conversations.renameSession(threadId, name);
      changed(threadId);
      sendJson(response, session, 202);
      return true;
    }
    if (url.pathname === "/api/session/review") {
      const binding = await authorize();
      if (execution.getStatus(threadId).active) {
        sendJson(response, { error: "当前任务完成后才能开始审查" }, 409);
        return true;
      }
      if (isEmployeeDirectBinding(binding)) await employeeRuntime.reviewSession(binding.agentId);
      else await conversations.reviewSession(threadId);
      changed(threadId);
      sendJson(response, { threadId, status: "started" }, 202);
      return true;
    }
    if (url.pathname === "/api/session/revert") {
      const { beforeTurnId } = body;
      if (!threadId || !beforeTurnId) throw Object.assign(new Error("请选择要重新编辑的消息"), { statusCode: 400 });
      const binding = await authorize();
      const applyRevert = async () => {
        if (execution.getStatus(threadId).active) throw Object.assign(new Error("请先停止当前回复再重新编辑"), { statusCode: 409 });
        const employee = isEmployeeDirectBinding(binding) && binding.agentId;
        const read = history(employee);
        const removed = new Set([beforeTurnId]);
        const revert = async turn => {
          removed.add(turn);
          // Capture the native suffix before the rollback, keeping earlier interrupted inputs.
          if (execution.supplementalMessages?.(threadId).some(m => m.source === "interrupted-steer")
              || submissionStore?.deliveryForThread(threadId).some(entry => entry.interruptedTurns?.length)) {
            const { messages } = await read({ readOnly: true });
            const cut = messages.findIndex(m => m.turnId === turn || m.protocolTurnId === turn);
            if (cut >= 0) for (const m of messages.slice(cut)) {
              if (m.turnId) removed.add(m.turnId);
              if (m.protocolTurnId) removed.add(m.protocolTurnId);
            }
          }
          return employee ? employeeRuntime.revertSession(employee,turn) : conversations.revertSession(threadId,turn);
        };
        if (museMessages?.revert) await museMessages.revert(threadId,beforeTurnId,read,revert);
        else await revert(beforeTurnId);
        submissionStore?.forgetInterrupted(threadId, removed);
        execution.clearCompletedMessages?.(threadId, removed);
      };
      if (followUpQueue?.withThreadLock) await followUpQueue.withThreadLock(threadId, applyRevert);
      else await applyRevert();
      changed(threadId);
      sendJson(response, { threadId });
      return true;
    }
    if (url.pathname === "/api/session/copy") {
      const { roomId, title } = body;
      let source;
      if (roomId) source = roomTranscript(roomDirectory.require(roomId));
      else {
        if (!threadId) throw Object.assign(Error("请选择要复制的对话"), { statusCode: 400 });
        const binding = await authorize(true);
        source = await transcript(binding);
      }
      if (source) source = { ...source, title: String(title || source.title || source.name || "对话").slice(0, 120) };
      const result = await withCopyHistory(source, source?.cwd || projectRoot,
        (id, copySource) => conversations.createCopy(threadId || "", id, copySource, ...attribution));
      changed(result.session.threadId);
      sendJson(response, { session: result.session }, 201);
      return true;
    }
    if (url.pathname === "/api/session/fork") {
      const lastTurnId = String(body.lastTurnId || "").trim();
      if (!threadId || !lastTurnId) {
        sendJson(response, { error: "threadId and lastTurnId are required" }, 400);
        return true;
      }
      const binding = await authorize();
      const status = execution.getStatus(threadId);
      if (status.active && (!status.turnId || lastTurnId === status.turnId)) {
        sendJson(response, { error: "当前任务运行中，请完成后再从这里继续" }, 409);
        return true;
      }
      let session;
      if (hasExternal()) {
        const snapshot = await transcript(binding,lastTurnId);
        const { current } = await (isEmployeeDirectBinding(binding)
          ? employeeRuntime.getModelSelection(binding.agentId) : conversations.getModelSelection(threadId));
        const model = qualifyModel(current.modelProviderId,current.model);
        const settings = { ...attribution[0], reasoningEffort:current.reasoningEffort };
        const result = model ? await transfer(model,settings,snapshot)
          : await withCopyHistory(snapshot,snapshot.cwd,(id,history) =>
            conversations.createCopy(threadId,id,history,{...attribution[0],forkedFromId:threadId}));
        session = result.session;
        changed(session.threadId);
      } else {
        session = isEmployeeDirectBinding(binding)
          ? await employeeRuntime.forkSession(binding.agentId, lastTurnId, ...attribution)
          : await conversations.forkSession(threadId, lastTurnId, ...attribution);
      }
      sendJson(response, {
        session,
        sourceThreadId: threadId,
        forkedFromTurnId: lastTurnId,
      }, 201);
      return true;
    }
    if (url.pathname === "/api/session/provider-copy") {
      const model = String(body.model || "").trim();
      if (!threadId || !model) {
        sendJson(response, { error: "threadId and model are required" }, 400);
        return true;
      }
      const binding = await authorize();
      if (isEmployeeDirectBinding(binding)) throw Object.assign(new Error("员工对话请在员工详情中切换模型"), { statusCode: 409 });
      if (execution.getStatus(threadId).active) throw Object.assign(new Error("当前任务运行中，请完成后再切换配置"), { statusCode: 409 });
      const reasoningEffort = String(body.reasoningEffort || "").trim();
      const requestId = String(body.requestId || "").trim().slice(0, 160);
      const key = requestId && JSON.stringify([threadId, requestId, model, reasoningEffort, creator]);
      let copy = key && providerCopies.get(key);
      if (!copy) {
        copy = Promise.resolve(hasExternal() ? transcript(binding) : null)
          .then(snapshot => transfer(model,{reasoningEffort,...creator},snapshot)).then(result => {
          changed(result.session.threadId);
          return result;
        });
        if (key) {
          providerCopies.set(key, copy);
          void copy.then(() => {
            const expiry = setTimeout(() => providerCopies.delete(key), 10 * 60_000);
            expiry.unref?.();
          }, () => providerCopies.delete(key));
        }
      }
      const result = await copy;
      sendJson(response, result, 201);
      return true;
    }
    const binding = await authorize();
    if (url.pathname === "/api/session/archive" && execution.getStatus(threadId).active) {
      sendJson(response, { error: "当前任务运行中，请完成后再归档" }, 409);
      return true;
    }
    const archive = url.pathname === "/api/session/archive";
    if (archive && isEmployeeDirectBinding(binding)) {
      sendJson(response, { error: "员工主对话不能归档" }, 409);
      return true;
    }
    const result = archive ? await conversations.archiveSession(threadId)
      : isEmployeeDirectBinding(binding) ? await employeeRuntime.unarchiveSession(binding.agentId)
      : await conversations.unarchiveSession(threadId);
    changed(threadId);
    sendJson(response, result, 202);
    return true;
  };
}
