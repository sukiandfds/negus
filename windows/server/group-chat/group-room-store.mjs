import { isDeepStrictEqual } from "node:util";
import { createMessageHistory, safeSequence } from "./message-history.mjs";
import { randomUUID } from "node:crypto";
import { loadEmployeeDefinitions } from "../employees/employee-definitions.mjs";
import { createAgentContext } from "./agent-context.mjs";
import {
  applyCollaborationChange,
  collaborationView,
  normalizeCollaborationState,
} from "./collaboration-state.mjs";
import { actorName } from "../external-assistant/access.mjs";
import { maxFiles } from "../media/attachment-limits.mjs";
import { CURRENT_MODEL_PROVIDER_ID } from "../models/model-provider-service.mjs";
import { readJsonFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";

const cleanText = (value, maxLength) => String(value || "").trim().slice(0, maxLength);
const replyExcerpt = (message) => {
  const text = cleanText(message?.text, 160);
  if (text) return text;
  const names = (Array.isArray(message?.attachments) ? message.attachments : [])
    .map((file) => cleanText(file?.name, 80))
    .filter(Boolean);
  return cleanText(names.join("、"), 160);
};
const initialAgent = (definition, saved = {}, defaultModelSettings = null) => {
  const explicitSelection = saved.modelSelectionSource === 'explicit';
  const hasThread = Boolean(saved.threadId);
  const defaults = defaultModelSettings && !explicitSelection && !hasThread ? defaultModelSettings : null;
  const pendingModelSettings = saved.pendingModelSettings?.modelSelectionSource === 'explicit'
    ? saved.pendingModelSettings : null;
  return {
    ...definition,
    modelProviderId: defaults?.modelProviderId
      || cleanText(saved.modelProviderId, 80) || cleanText(definition.modelProviderId, 80) || CURRENT_MODEL_PROVIDER_ID,
    model: defaults?.model || cleanText(saved.model, 120) || cleanText(definition.model, 120) || "",
    reasoningEffort: defaults?.reasoningEffort
      || cleanText(saved.reasoningEffort, 40) || cleanText(definition.reasoningEffort, 40) || "",
    modelSelectionSource: explicitSelection ? 'explicit' : 'default',
    pendingModelSettings,
    threadId: cleanText(saved.threadId, 80) || null,
    phase: "idle",
    label: saved.threadId ? "等待新任务" : "尚未启动",
    detail: "",
    active: false,
    updatedAt: saved.updatedAt || null,
  };
};

export const createGroupRoomStore = async ({ stateFile, project, projectId = "", roomId = "", record = null, agentDefinitions = null, broadcast = () => {}, onMessageCreated = () => {}, defaultModelSettings = null }) => {
  const definitions = agentDefinitions || await loadEmployeeDefinitions();
  const stored = await readJsonFile(stateFile, {});

  const projectName = cleanText(project, 160) || "project";
  const linkedProjectId = cleanText(projectId, 200) || cleanText(stored.projectId, 200) || projectName;
  const linkedRoomId = cleanText(roomId, 120) || cleanText(stored.roomId, 120) || "current-project";

  const savedAgents = new Map((Array.isArray(stored.agents) ? stored.agents : []).map((agent) => [agent.id, agent]));
  // Older cursors skipped unrepresented rows. Replay public history once on demand.
  const storedContextSequences = stored.version >= 5 && stored.agentContextSequences && typeof stored.agentContextSequences === "object"
    && !Array.isArray(stored.agentContextSequences) ? stored.agentContextSequences : {};
  const agents = new Map(definitions.map((definition) => [
    definition.id, initialAgent(definition, savedAgents.get(definition.id), defaultModelSettings),
  ]));
  const agentContextSequences = new Map(Object.entries(storedContextSequences).map(([id, seq]) => [id, safeSequence(seq)]));
  let shared = normalizeCollaborationState(stored.shared);
  const messages = (Array.isArray(stored.messages) ? stored.messages : [])
    .filter((message) => message?.id && message?.createdAt
      && (message?.text
        || (Array.isArray(message?.attachments) && message.attachments.length)
        || (Array.isArray(message?.artifactIds) && message.artifactIds.length)))
    .map((message, index) => ({
      ...message,
      authorName: message.authorId?.startsWith("external:") ? actorName(message.authorId.slice(9)) : message.authorName,
      clientMessageId: cleanText(message.clientMessageId, 80) || null,
      workId: cleanText(message.workId, 160) || null,
      sequence: Number.isSafeInteger(message.sequence) && message.sequence > 0 ? message.sequence : index + 1,
      artifactIds: [...new Set((Array.isArray(message.artifactIds) ? message.artifactIds : [])
        .map((id) => cleanText(id, 80)).filter(Boolean))],
      failure: message.failure === true,
      editedAt: cleanText(message.editedAt, 40) || null,
      editHistory: (Array.isArray(message.editHistory) ? message.editHistory : [])
        .map((edit) => ({ text: cleanText(edit?.text, 12000), editedAt: cleanText(edit?.editedAt, 40), ...(edit?.actor && { actor: edit.actor }) }))
        .filter((edit) => edit.text && edit.editedAt)
        .slice(-20),
    }));
  const history = createMessageHistory(messages);
  // Successful same-turn inputs beyond an unread gap are sparse receipts.
  // Keep only their room-local IDs until the contiguous cursor catches up.
  const acceptedByAgent = new Map();
  for (const [id, ids] of Object.entries(stored.acceptedGroupInputs || {})) {
    if (!Array.isArray(ids) || !agentContextSequences.has(id)) continue;
    const accepted = new Set(ids.filter(key => history.get(key)?.sequence > agentContextSequences.get(id)));
    if (accepted.size) acceptedByAgent.set(id, accepted);
  }
  const members = new Map();
  const activeWorks = new Map();
  let nextMessageSequence = messages.reduce((latest, message) => Math.max(latest, message.sequence), 0);

  const publicAgent = ({ instructions, ...agent }) => agent;
  const listAgents = () => [...agents.values()].map(publicAgent);
  const setAgents = profiles => {
    for (const [id, agent] of agents) savedAgents.set(id, agent);
    agents.clear();
    for (const profile of profiles) {
      agents.set(profile.id, initialAgent(profile, savedAgents.get(profile.id), defaultModelSettings));
      if (!agentContextSequences.has(profile.id)) agentContextSequences.set(profile.id, 0);
    }
  };
  // Serialize cursor commits with message writes. A concurrent snapshot must
  // never publish a failed cursor or overwrite a successful one with stale data.
  let pending = Promise.resolve();
  const persist = (advance) => {
    pending = pending.catch(() => {}).then(async () => {
      const sequences = new Map(agentContextSequences);
      const receipts = new Map(acceptedByAgent);
      if (advance) {
        const { id, reset, messageIds = [] } = advance;
        let through = reset ? 0 : Math.max(sequences.get(id) || 0, advance.sequence);
        const accepted = new Set(reset ? [] : [...(receipts.get(id) || []), ...messageIds]);
        for (const key of accepted) {
          if (!(history.get(key)?.sequence > through)) accepted.delete(key);
        }
        if (accepted.size) {
          for (const message of history.after(through).sort((a, b) => a.sequence - b.sequence)) {
            if (!accepted.delete(message.id)) break;
            through = message.sequence;
          }
        }
        sequences.set(id, through);
        if (accepted.size) receipts.set(id, accepted);
        else receipts.delete(id);
      }
      await writeJsonFileAtomic(stateFile, {
        version: 6,
        projectId: linkedProjectId,
        roomId: linkedRoomId,
        messages,
        agents: [...savedAgents.values()].filter(agent => !agents.has(agent.id)).map(publicAgent).concat(listAgents()),
        agentContextSequences: Object.fromEntries(sequences),
        acceptedGroupInputs: Object.fromEntries([...receipts].map(([id, ids]) => [id, [...ids]])),
        shared,
      });
      if (advance) {
        agentContextSequences.set(advance.id, sequences.get(advance.id));
        if (receipts.has(advance.id)) acceptedByAgent.set(advance.id, receipts.get(advance.id));
        else acceptedByAgent.delete(advance.id);
      }
    });
    return pending;
  };
  const emit = (value) => broadcast({ ...value, roomId: linkedRoomId });
  const activeMembers = () => {
    const cutoff = Date.now() - 60000;
    for (const [id, member] of members) if (Date.parse(member.lastSeenAt) < cutoff) members.delete(id);
    return [...members.values()];
  };

  const info = () => ({
    id: linkedRoomId,
    agentIds: [...agents.keys()],
    projectId: linkedProjectId,
    name: record ? record.name : `${projectName} 项目群`,
    messageCount: messages.length,
    ...(record?.creator && { createdBy: record.creator.id === 'user' ? 'user' : 'assistant', creatorName: record.creator.name }),
    ...(record && { createdAt: record.createdAt,
      archived: Boolean(record.archived), lastActivityAt: messages.at(-1)?.createdAt || record.createdAt }),
  });
  const snapshot = () => ({
    project: projectName,
    projectId: linkedProjectId,
    room: info(),
    messages: messages.slice(-300),
    agents: listAgents(),
    members: activeMembers(),
    activeWorks: [...activeWorks.values()],
    shared: collaborationView(shared),
    readProgress: contextProgress(),
  });

  const beginAgentWork = ({ workId, agentId, agentName, startedAt }) => {
    const id = cleanText(workId, 160);
    const cleanAgentId = cleanText(agentId, 80);
    const agent = agents.get(cleanAgentId);
    if (!id || !agent) return null;
    const work = {
      workId: id,
      agentId: cleanAgentId,
      agentName: cleanText(agentName, 80) || agent.name,
      startedAt: cleanText(startedAt, 40) || new Date().toISOString(),
      phase: "working",
    };
    activeWorks.set(id, work);
    return work;
  };

  const finishAgentWork = (workId) => activeWorks.delete(cleanText(workId, 160));

  const touchMember = (memberId, name) => {
    const id = cleanText(memberId, 80);
    const displayName = cleanText(name, 40);
    if (!id || !displayName) throw Object.assign(new Error("成员名称不能为空"), { statusCode: 400 });
    const member = { id, name: displayName, lastSeenAt: new Date().toISOString() };
    members.set(id, member);
    emit({ type: "group_members_changed", members: activeMembers() });
    return member;
  };

  const addMessageWithStatus = async ({
    type = "human",
    authorId,
    authorName,
    sharedBy, shareSource, messageSender,
    agentId = null,
    targetAgentIds = [],
    text,
    attachments = [],
    clientMessageId = null,
    workId = null,
    sourceTaskId = null,
    itemId = null,
    phase = null,
    preserveText = false,
    replyTo = null,
    failure = false,
    replaceExisting = false,
  }) => {
    const content = preserveText
      ? String(text || "").slice(0, 12000)
      : cleanText(text, 12000);
    const cleanAuthorId = cleanText(authorId, 80);
    const cleanClientMessageId = cleanText(clientMessageId, 80) || null;
    const cleanWorkId = cleanText(workId, 160) || null;
    const cleanItemId = phase === "commentary" ? cleanText(itemId, 160) || null : null;
    const identity = { clientMessageId: cleanClientMessageId, authorId: cleanAuthorId, workId: cleanWorkId, itemId: cleanItemId };
    const existing = history.find(identity);
    if (existing && !replaceExisting) return { message: existing, created: false };
    const files = (Array.isArray(attachments) ? attachments : []).slice(0, maxFiles).map((file) => ({
      id: cleanText(file.id, 80),
      name: cleanText(file.name, 160),
      mimeType: cleanText(file.mimeType, 120),
      url: cleanText(file.url, 240),
      ...(file.htmlPreview && { htmlPreview: file.htmlPreview }),
    })).filter((file) => file.id && file.name && file.url);
    if (!content.trim() && !files.length) throw Object.assign(new Error("消息不能为空"), { statusCode: 400 });
    if (existing) {
      const sameFiles = !files.length || isDeepStrictEqual(existing.attachments, files);
      if (sameFiles && existing.text === content && existing.failure === (failure === true)) {
        return { message: existing, created: false, updated: false };
      }
      existing.text = content;
      if (files.length) existing.attachments = files;
      existing.failure = failure === true;
      await persist();
      emit({ type: "group_message_updated", message: existing });
      return { message: existing, created: false, updated: true };
    }
    const targets = [...new Set((Array.isArray(targetAgentIds) ? targetAgentIds : [])
      .map((id) => cleanText(id, 80))
      .filter((id) => agents.has(id)))];
    const replySource = replyTo && typeof replyTo === "object" ? replyTo : null;
    const replyId = cleanText(replySource?.id, 80);
    const replyMessage = replyId ? history.get(replyId) : null;
    const reply = replyMessage ? {
      id: replyMessage.id,
      authorId: replyMessage.messageSender?.id || replyMessage.authorId,
      authorName: cleanText(replyMessage.authorName, 40) || "成员",
      text: replyExcerpt(replyMessage),
      sequence: replyMessage.sequence,
    } : null;
    const message = {
      id: randomUUID(),
      clientMessageId: cleanClientMessageId,
      workId: cleanWorkId,
      ...(sourceTaskId && { sourceTaskId }),
      ...(cleanItemId ? { itemId: cleanItemId, phase: "commentary" } : {}),
      sequence: ++nextMessageSequence,
      type,
      authorId: cleanAuthorId,
      authorName: cleanText(authorName, 40),
      ...(messageSender && {messageSender}),
      ...(sharedBy?.id && { sharedBy }),
      ...(shareSource && { shareSource }),
      agentId: agentId || targets[0] || null,
      targetAgentIds: targets,
      replyTo: reply,
      text: content,
      attachments: files,
      artifactIds: [],
      failure: failure === true,
      createdAt: new Date().toISOString(),
    };
    history.append(message);
    await persist();
    emit({ type: "group_message_created", message, messageCount: messages.length });
    if (message.type === "agent") {
      try {
        await onMessageCreated({
          message: { ...message },
          projectId: linkedProjectId,
          roomId: linkedRoomId,
        });
      } catch (error) {
        console.warn(`[group-room] employee message link failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { message, created: true };
  };

  const addMessage = async (params) => (await addMessageWithStatus(params)).message;

  const getAgent = (agentId) => agents.get(agentId) || null;
  const getMessage = history.get;
  const getAgentContext = createAgentContext({ history, agents, agentContextSequences, acceptedByAgent });
  const isUserMessage = message => Boolean(message?.type === "human"
    && message.authorId && message.authorId !== "system"
    && !message.authorId.startsWith("external:")
    && !agents.has(message.authorId));

  function contextProgress() {
    return [...agents.keys()].map(agentId => {
      const readSequence = agentContextSequences.get(agentId) || 0;
      const accepted = acceptedByAgent.get(agentId);
      const unread = history.after(readSequence)
        .filter(message => message.type !== "system"
          && !(message.type === "agent" && (message.agentId === agentId || message.authorId === agentId))
          && !accepted?.has(message.id))
        .sort((left, right) => left.sequence - right.sequence);
      return {
        agentId,
        name: agents.get(agentId)?.name || agentId,
        readSequence,
        latestSequence: nextMessageSequence,
        pendingCount: unread.length,
        nextSequence: unread[0]?.sequence || null,
      };
    });
  }

  async function updateShared(change, actor) {
    const outcome = applyCollaborationChange(shared, change, { actor, messageFor: getMessage, isUserMessage });
    shared = outcome.state;
    await persist();
    emit({ type: "group_shared_updated", shared: collaborationView(shared), readProgress: contextProgress() });
    return outcome.result;
  }

  async function recordTaskOutcome(outcome) {
    return updateShared({ action: "task_outcome", ...outcome }, { id: "negus:group", name: "群聊任务" });
  }

  const advanceAgentContext = async (agentId, sequence, messageIds = []) => {
    if (!agents.has(agentId)) throw Object.assign(new Error("Agent does not exist"), { statusCode: 404 });
    const current = agentContextSequences.get(agentId) || 0;
    const next = Math.max(current, safeSequence(sequence));
    if (next === current && !messageIds.length) return current;
    await persist({ id: agentId, sequence: next, messageIds });
    emit({ type: "group_shared_updated", shared: collaborationView(shared), readProgress: contextProgress() });
    return agentContextSequences.get(agentId);
  };

  const attachArtifact = async (messageId, artifactId) => {
    const message = getMessage(cleanText(messageId, 80));
    if (!message) throw Object.assign(new Error("群消息不存在"), { statusCode: 404 });
    const id = cleanText(artifactId, 80);
    if (!id) throw Object.assign(new Error("artifactId 不能为空"), { statusCode: 400 });
    if (message.artifactIds.includes(id)) return message;
    message.artifactIds.push(id);
    await persist();
    emit({ type: "group_message_updated", message: { ...message } });
    return message;
  };

  const editMessage = async (messageId, { actor, text, clientMessageId = "", expectedText }) => {
    if (info().archived) throw Object.assign(Error("群聊已归档，请先恢复"), { statusCode: 409 });
    const message = getMessage(cleanText(messageId, 80));
    if (!message || message.type !== "human") throw Object.assign(new Error("群消息不存在或不可编辑"), { statusCode: 404 });
    if (!actor?.id) throw Object.assign(Error("缺少编辑者身份"), { statusCode: 400 });
    if ((clientMessageId && message.clientMessageId !== cleanText(clientMessageId, 80))
      || (expectedText !== undefined && message.text !== expectedText && message.text !== cleanText(text, 12000))) {
      throw Object.assign(new Error("群消息已变化，请刷新后重试"), { statusCode: 409 });
    }
    const content = cleanText(text, 12000);
    if (!content) throw Object.assign(new Error("消息不能为空"), { statusCode: 400 });
    if (content === message.text) return message;
    const editedAt = new Date().toISOString();
    message.editHistory = [...(message.editHistory || []), { text: message.text, editedAt, actor }].slice(-20);
    message.text = content;
    message.editedAt = editedAt;
    message.editedBy = actor;
    await persist();
    emit({ type: "group_message_updated", message: { ...message } });
    return message;
  };

  const updateAgent = async (agentId, patch) => {
    const current = agents.get(agentId);
    if (!current) throw Object.assign(new Error("Agent 不存在"), { statusCode: 404 });
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    agents.set(agentId, next);
    await persist(next.threadId !== current.threadId ? { id: agentId, reset: true } : undefined);
    const agent = publicAgent(next);
    emit({ type: "group_agent_updated", agent });
    return agent;
  };

  await persist();
  return {
    info,
    setAgents,
    listAgents,
    latestMessage: () => messages.at(-1),
    snapshot,
    touchMember,
    leaveMember(id) {
      members.delete(id);
      emit({ type: "group_members_changed", members: activeMembers() });
    },
    addMessage,
    addMessageWithStatus,
    getAgent,
    getMessage,
    findMessage: history.find,
    getMessagePage: history.page,
    getAgentContext,
    advanceAgentContext,
    sharedState: () => collaborationView(shared),
    updateShared,
    recordTaskOutcome,
    isHeld: goalId => Boolean(shared.holds.find(row => row.active
      && (!goalId || !row.goalId || row.goalId === goalId))),
    contextProgress,
    beginAgentWork,
    finishAgentWork,
    attachArtifact,
    editMessage,
    updateAgent,
    close: () => pending,
  };
};
