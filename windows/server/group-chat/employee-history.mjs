const projectedGroupText = (message) => {
  const text = String(message?.text || "").trim();
  const replyName = String(message?.replyTo?.authorName || "").trim();
  const replyText = String(message?.replyTo?.text || "").trim();
  const reply = replyName ? `（回复${replyName}${replyText ? `：${replyText}` : ""}）` : "";
  const attachmentNames = (Array.isArray(message?.attachments) ? message.attachments : [])
    .map((file) => String(file?.name || "").trim())
    .filter(Boolean);
  return [text, reply, attachmentNames.length ? `附件：${attachmentNames.join("、")}` : ""].filter(Boolean).join("\n");
};
const projectedGroupMessage = ({ message, binding, employeeId }) => ({
  id: `group:${binding.roomId}:${message.id}`,
  role: message.type === "agent" && (message.agentId === employeeId || message.authorId === employeeId)
    ? "assistant"
    : "user",
  text: projectedGroupText(message),
  authorId: message.authorId,
  authorName: message.authorName,
  sequence: message.sequence,
  createdAt: message.createdAt,
  source: "group",
  projectId: binding.projectId,
  targetProjectId: binding.targetProjectId,
  executionRoot: binding.executionRoot,
  roomId: binding.roomId,
  groupMessageId: message.id,
});

// Project each batch once, whether the employee authored it or received it as context.
export function employeeGroupHistory({ registry, projects, getRoom, history, broadcast }) {
  async function record({ identity, room, agentId, threadId, messages, quotedMessage, completed }) {
    const employee = registry.get(agentId);
    if (!employee || !threadId || !room || !identity) return;
    const delivered = Array.isArray(messages) ? messages.filter(Boolean) : [];
    if (quotedMessage?.id && !delivered.some(m => m.id === quotedMessage.id)) delivered.push(quotedMessage);
    if (!delivered.length) return;
    delivered.sort((a, b) => (Number(a.sequence) || 0) - (Number(b.sequence) || 0));
    const { id: roomId, name } = room.info();
    const binding = await history().openGroupForAgent({
      agentId, threadId, roomId, title: `${name} · ${employee.name}`,
      projectId: projects.getForEmployee(agentId)?.projectId,
      targetProjectId: identity.projectId, executionRoot: identity.root || identity.roots?.project,
    });
    if (!binding) return;
    const { conversationId, projectId, targetProjectId, executionRoot } = binding;
    const projected = delivered.map(message => projectedGroupMessage({ message, binding, employeeId: agentId }));
    await history().appendMessages({ conversationId, messages: projected.filter(m => completed || m.text) });
    const event = { employeeId: agentId, threadId, conversationId, source: "group", projectId, targetProjectId, roomId };
    if (completed) broadcast({ ...event, type: "employee_message_completed", message: projected[0], executionRoot });
    broadcast({ ...event, type: "sessions_changed" });
  }

  function onMessageCreated({ message, projectId, roomId }) {
    if (message?.type !== "agent") return;
    const room = getRoom(roomId);
    const agentId = String(message.agentId || message.authorId || "").trim();
    return record({ identity: projects.get(projectId), room, agentId,
      threadId: room?.getAgent(agentId)?.threadId, messages: [message], completed: true });
  }
  return { record, onMessageCreated };
}
