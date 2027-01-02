import { groupService, shareTargets, shareMessage, forwardMessages, postGroupMessage } from "./sharing.mjs";
import { resolveIncoming } from "../media/cos-attachments.mjs";
import { readJson, sendJson } from "../http/request-utils.mjs";
import { randomUUID } from "node:crypto";

const member = body => {
  const id = String(body.memberId || "").trim();
  if (id.startsWith("external:")) throw Object.assign(Error("网页成员标识不可使用助手身份"), { statusCode: 403 });
  return { id, name: "我" };
};

export const createGroupRoutes = ({ groupRoom, roomDirectory, media, multiAgentDirectory }) => async (request, response, url) => {
  const resolveRoom = (body = {}) => roomDirectory.require(body.roomId || url.searchParams.get("roomId") || groupRoom.info().id);
  if (url.pathname === "/api/group/rooms") {
    if (request.method === "GET") sendJson(response, { rooms: roomDirectory.list() });
    else if (request.method === "POST") sendJson(response, { room: await roomDirectory.create(await readJson(request)) }, 201);
    else if (request.method === "PATCH") {
      const input = await readJson(request);
      sendJson(response, { room: await roomDirectory.update(input.roomId, input) });
    } else return false;
    return true;
  }
  if (url.pathname === "/api/group/snapshot") {
    const room = resolveRoom();
    const page = room.getMessagePage({ limit: url.searchParams.get("limit") });
    sendJson(response, { ...room.snapshot(), messages: page.messages, history: { ...page, messages: undefined } });
    return true;
  }
  if (url.pathname === "/api/group/messages" && request.method === "GET") {
    const room = resolveRoom();
    const sequence = key => {
      const value = url.searchParams.get(key);
      return value && /^\d+$/.test(value) ? Number(value) : undefined;
    };
    sendJson(response, room.getMessagePage({
      beforeSequence: sequence("before"),
      afterSequence: sequence("after"),
      aroundSequence: sequence("around"),
      date: url.searchParams.get("date"),
      limit: url.searchParams.get("limit"),
    }));
    return true;
  }
  if ((url.pathname === "/api/group/join" || url.pathname === "/api/group/presence") && request.method === "POST") {
    const body = await readJson(request);
    const actor = member(body);
    sendJson(response, resolveRoom(body).touchMember(actor.id, actor.name));
    return true;
  }
  if (url.pathname === "/api/group/agent-settings" && request.method === "POST") {
    const body = await readJson(request);
    const room = resolveRoom(body);
    const service = groupService(multiAgentDirectory, room);
    const agentId = String(body.agentId || "").trim();
    const modelProviderId = String(body.modelProviderId || "current").trim();
    const model = String(body.model || "").trim();
    const reasoningEffort = String(body.reasoningEffort || "").trim();
    if (!agentId || !modelProviderId || !model) {
      sendJson(response, { error: "Agent、模型供应商和模型不能为空" }, 400);
      return true;
    }
    sendJson(response, await service.updateAgentSettings(agentId, { modelProviderId, model, reasoningEffort }));
    return true;
  }
  if (url.pathname === "/api/group/interrupt" && request.method === "POST") {
    const body = await readJson(request);
    const room = resolveRoom(body);
    const service = groupService(multiAgentDirectory, room);
    sendJson(response, await service.interruptDiscussion(), 202);
    return true;
  }
  if (url.pathname === "/api/group/shared") {
    if (request.method === "POST") {
      const body = await readJson(request);
      const room = resolveRoom(body);
      const action = String(body.action || "").trim();
      if (!["hold", "clear_hold"].includes(action)) {
        sendJson(response, { error: "群共享状态网页入口只支持暂停或恢复写入" }, 400);
        return true;
      }
      const actor = member(body);
      const service = groupService(multiAgentDirectory, room);
      const result = await service.updateShared({
        action, active: body.active !== false, reason: String(body.reason || "").trim(),
      }, actor);
      sendJson(response, { result, shared: room.sharedState(), readProgress: room.contextProgress() }, 202);
      return true;
    }
  }
  if (url.pathname === "/api/group/share-targets" && request.method === "GET") {
    const sourceRoom = roomDirectory.require(url.searchParams.get("sourceRoomId") || groupRoom.info().id);
    const agentId = String(url.searchParams.get("agentId") || "").trim();
    sendJson(response, shareTargets(roomDirectory, sourceRoom, agentId));
    return true;
  }
  if (request.method === "POST" && ["/api/group/share", "/api/group/forward"].includes(url.pathname)) {
    const body = await readJson(request);
    const source = roomDirectory.require(body.sourceRoomId);
    const target = roomDirectory.require(body.targetRoomId);
    const requestId = String(body.requestId || "").trim();
    if (url.pathname === "/api/group/share") {
      const result = await shareMessage(source, target, { requestId, messageId: String(body.messageId || "").trim(), actor: body.memberId ? member(body) : { id: "user", name: "我" } });
      sendJson(response, result, result.deduplicated ? 200 : 201);
    } else {
      const messageIds = [...new Set((Array.isArray(body.messageIds) ? body.messageIds : [])
        .map(value => String(value || "").trim()).filter(Boolean))].slice(0, 50);
      const result = await forwardMessages(source, target, groupService(multiAgentDirectory, target), {
        requestId, messageIds, actor: member(body),
      });
      sendJson(response, result, 202);
    }
    return true;
  }
  if (url.pathname !== "/api/group/message" || !["POST", "PATCH"].includes(request.method)) return false;

  const body = await readJson(request);
  const room = resolveRoom(body);
  const actor = member(body);
  if (request.method === "PATCH") {
    const messageId = String(body.messageId || "").trim();
    if (!messageId) {
      sendJson(response, { error: "群消息标识不能为空" }, 400);
      return true;
    }
    sendJson(response, {
      message: await room.editMessage(messageId, {
        actor,
        expectedText: body.expectedText,
        clientMessageId: String(body.clientMessageId || "").trim(),
        text: body.text,
      }),
    });
    return true;
  }

  const service = groupService(multiAgentDirectory, room);
  const text = String(body.text || '').trim();
  const attachments = await resolveIncoming(media, body.attachmentIds);
  const requestId = String(body.clientMessageId || randomUUID());
  sendJson(response, await postGroupMessage(room, service, { requestId, actor, text, attachments, replyTo: body.replyTo,
    agentIds: Array.isArray(body.agentIds) ? body.agentIds : [body.agentId].filter(Boolean) }), 202);
  return true;
};
