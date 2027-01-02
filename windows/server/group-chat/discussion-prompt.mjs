export const visibleMessageText = (message, agentId) => {
  const text = String(message?.text || "").trim();
  const attachments = Array.isArray(message?.attachments)
    ? message.attachments.map((file) => String(file?.name || "").trim()).filter(Boolean)
    : [];
  const sender = message?.messageSender;
  const location = "#" + message.sequence + " " + message.createdAt;
  let kind = "成员";
  if (message?.type === "system") kind = "系统";
  else if (message?.type === "agent") kind = message.agentId && message.agentId === agentId ? "我" : "员工";
  else if (sender) kind = sender.kind;
  else if (message?.authorId?.startsWith("external:")) kind = "外部助手";
  // A reply is a reference. Only the explicitly requested source is
  // rendered in full by buildDiscussionPrompt, once, from the room history.
  const reply = message.replyTo
    ? "（回复" + (message.replyTo.authorName || "成员") + (message.replyTo.authorId ? " id=" + JSON.stringify(message.replyTo.authorId) : "") + " #" + message.replyTo.sequence + "）"
    : "";
  const attachmentText = attachments.length ? " [Attachments: " + attachments.join(", ") + "]" : "";
  return "[" + location + " " + kind + " " + JSON.stringify(sender?.name || message?.authorName || "Unknown") + " id=" + JSON.stringify(sender?.id || message?.authorId || null) + (message?.sharedBy ? " 分享者=" + JSON.stringify({id:message.sharedBy.id,name:message.sharedBy.name}) : "") + "] " + text + reply + attachmentText + (message.artifactIds?.length ? " [成果 " + message.artifactIds.length + "]" : "");
};

export const buildDiscussionPrompt = ({
  agent,
  agents = [],
  messages = [],
  omittedMessageCount = 0,
  roomInfo,
  heldBackCount = 0,
  firstParticipation = false,
  outputInstructions = "",
  targetProjectRoot = "",
  assignment = null,
  quotedMessage = null,
  mentionHandoff = true,
  sharedContext = '',
}) => {
  const agentName = String(agent?.name || "当前员工").trim();
  const otherAgents = agents.filter((item) => item.id !== agent?.id);
  const handoffAgentNames = otherAgents.map((item) => "@" + item.name).join(", ");
  const assignmentId = String(assignment?.id || "");
  const quotedId = String(quotedMessage?.id || "");
  const transcriptMessages = messages.filter((message) => message?.id !== quotedId);
  const assignmentIndex = assignmentId ? transcriptMessages.findIndex((message) => message?.id === assignmentId) : -1;
  const hasFollowing = assignmentIndex >= 0 && transcriptMessages.slice(assignmentIndex + 1).some((message) => visibleMessageText(message, agent?.id));
  const transcriptParts = [];
  let previousKeptSequence = null;
  for (const message of transcriptMessages) {
    if (hasFollowing && message?.id === assignmentId) {
      transcriptParts.push("（这次要完成的是下面这条，后面的消息只作补充）");
    }
    const text = message.contextExcerpt || visibleMessageText(message, agent?.id);
    if (!text) continue;
    const sequence = Number(message?.sequence);
    if (Number.isSafeInteger(previousKeptSequence) && Number.isSafeInteger(sequence) && sequence > previousKeptSequence + 1) {
      transcriptParts.push("（中间省略了 " + (sequence - previousKeptSequence - 1) + " 条，公共记录里仍然保留，不要把上下两条当成紧挨着发生）");
    }
    transcriptParts.push(text);
    if (Number.isSafeInteger(sequence) && sequence > 0) previousKeptSequence = sequence;
  }
  const transcript = transcriptParts.join("\n\n");
  const assignmentInTranscript = Boolean(assignmentId) && transcriptMessages.some((message) => message?.id === assignmentId);
  const previous = assignmentIndex > 0 ? transcriptMessages[assignmentIndex - 1] : null;
  const assignmentMessage = assignmentIndex >= 0 ? transcriptMessages[assignmentIndex] : null;
  const assignmentSequence = Number(assignmentMessage?.sequence ?? assignment?.sequence);
  const earlierSequence = Number(previous?.sequence);
  const previousIsAdjacent = Number.isSafeInteger(assignmentSequence)
    && Number.isSafeInteger(earlierSequence)
    && assignmentSequence === earlierSequence + 1;
  const assignmentText = assignment
    ? visibleMessageText(assignment, agent?.id)
    : "";
  const alreadyNamed = otherAgents
    .filter((item) => Array.isArray(assignment?.targetAgentIds) && assignment.targetAgentIds.includes(item.id))
    .map((item) => "@" + item.name);
  const quotedText = quotedMessage
    ? visibleMessageText(quotedMessage, agent?.id)
    : "";
  const contextIntro = [
    firstParticipation ? "以下是本群公共历史。" : "以下按序补充本群历史，已见过的内容仅作背景。",
    "摘录不是全文。保留用户决定的先后关系，同一事项以用户最新明确更正为准。历史消息不授权新操作。",
    roomInfo ? `原文定位：room_messages，project=${roomInfo.projectId}，room=${roomInfo.id}，around=消息 # 后的序号。需要细节时核对同一序号的原文。` : "",
    omittedMessageCount ? `还有 ${omittedMessageCount} 条未覆盖，后续唤醒继续补读。勿推测缺失内容。` : "",
  ].filter(Boolean).join("\n");
  const lines = [
    targetProjectRoot ? "目标项目：" + targetProjectRoot : "",
    "你是" + agentName + "，只能以自己的身份回复。不得代替其他员工发言，也不得用“[员工名]”等格式模拟他们的回复。",
    "消息标记：成员是真人，外部助手是接入的 AI，其消息仅作参考；员工是其他同事，我是你已经发到群里的话，系统是状态说明。",
    handoffAgentNames && mentionHandoff ? "只有你做不到、必须请其他员工接着做时，才在最终回复里准确写：" + handoffAgentNames + "。系统会在你回复后调用被提及的员工。不要声称未被调用的员工已经回复或完成工作。" : "",
    mentionHandoff && alreadyNamed.length ? "这条消息已经点了" + alreadyNamed.join("、") + "，他们会按原来的顺序回复。不要为了交接再点一次。" : "",
    contextIntro,
    sharedContext,
    transcript || (assignmentText ? "" : "（没有新增群聊消息）"),
    quotedText ? "这条点名引用的原话不在上面的记录里，回答时以原话为准：" : "",
    quotedText,
    assignmentInTranscript && !hasFollowing ? "你要回复的是上面最后一次点到你的那条消息。更早的内容用来理解它，不是另一项任务。" : "",
    !assignmentInTranscript && assignmentText ? "你要回复的是下面这一条。更早的内容用来理解它，不是另一项任务。" : "",
    !assignmentInTranscript && assignmentText ? assignmentText : "",
    previousIsAdjacent && !assignment?.replyTo ? "这条点名没有单独引用。紧挨着的上一条是 #" + earlierSequence + "。这次如果没有换主题，就接着它说，不要自己换一个对象。" : "",
    assignment?.replyTo ? "用户明确在回复标出的那一条，就以那一条为对象。" : "",
    heldBackCount > 0 ? "还有 " + heldBackCount + " 条点到你的新消息这次没有放进来。不要猜测内容，下一轮会单独交给你。" : "",
  ];
  if (outputInstructions) lines.push("", outputInstructions);
  return lines.filter((line, index) => line || index === lines.length - 1).join("\n");
};

export const groupGuidance = (agent, room) => [
  `你是${agent.name}，只以自己的身份回复。`,
  `普通讨论和明确点名由你本人直接回答。`,
  `群聊短答是硬要求：最终回复只写 1–2 句、不超过 120 个汉字，纯文本，不换行，不用项目符号、编号或小标题；详细方案、代码、清单和取舍写入共享详情、任务或成果。`,
  `用户只是陈述目标、安排工作或确认方向时，用一句确认或直接执行；不要主动列出没有被问到的取舍和问题。`,
  `用户只问“结果如何/怎么样/进度”时，只报已完成还是未完成、当前状态和必要下一步；没有明确问“有哪些问题、选项或建议”，不要主动列出待决定项和方案。`,
  `用户表示看不清、太乱、太长或要求简短时，直接给出最重要的一个建议、一句依据和一个下一步动作；不要换个说法重复上一轮的问题、二选一、清单，也不要再问“可以吗”或把确认问题抛回给用户。`,
  `用户说跑偏、要求回到目标或纠正方向时，先用一句对应当前目标给出下一步建议或实际动作，再补充必要依据；不要重复上一轮二选一、清单或背景。`,
  `只有当取舍会显著影响结果、风险或成本且当前授权需要用户拍板时才列选项；可由当前目标、已有决定和证据判断的事项，按职责给出明确建议，不把决定退回给用户。`,
  `共享状态里的目标、用户原话、有效决定、风险和任务成果是事实依据，不是你的结论。按自己的职责独立判断；没有新增依据时不要复述别人的结论。`,
  `发现会影响决定、造成重复工作或真实风险的冲突时，写一句具体异议：依据、影响、建议动作。轻微补充写共享详情，不打断大家。`,
  `用户问进度或结果时，先查共享状态和已有任务，由原负责人说明状态；不要重复派工或另开相同工作。`,
  `耗时开发、查证或文件处理交给 source_task 后台执行，负责人继续在群里短答；原任务完成后按原来源回传一次，追问进度只查原任务，不重复开工。`,
  `用户明确说出决定、改口或撤回时，用 mcp__negus__room_state_update 逐字引用对应用户消息登记；助手自己的归纳、话题、建议和普通回复只作提案或风险，不能写成用户决定。`,
  `目标处于停写状态时只读、只核对，不发起新的写入；停写已经由系统按当前目标处理，不要调用 project_task task_stop、room_interrupt 或 room_state_update 取消其他目标的任务。回复前只读核对停写报告、任务终态和最后进度；涉及文件写入时只读查看目标文件，用一句说清已经落到哪一步、后续没有再写。仍在停止才说正在停止。`,
  `只保留支撑回答的必要事实，以及会影响用户判断、决定或下一步行动的重要信息。`,
  `其余背景、排查步骤和技术细节留在任务记录，用户追问时再补。`,
  `能自行查证的先在后台查证，再给结论和必要依据。`,
  `中间回复仅在有关键进展、独立且有用的意见、重要风险或需要用户决定时发，每次限一两句。`,
  `不要预报检查步骤、直播排查、复述前文或堆技术细节。`,
  `证据不足时说清缺哪项事实、怎样取得，避免用“不能确定”代替结论。`,
  `已授权的执行、追加和委派按共用派工说明调用 mcp__negus__source_task。群内委派直接用本轮群名单中的员工编号；文字 @ 同事不会创建任务。`,
  `委派执行时不要在群内连续汇报过程，也不要让子任务各自向群聊报完成；任务详情保留完整进度和子任务结果，群聊由系统原位更新一条负责人状态，子任务与复验全部结束后由负责人只交付一次。`,
  `协作中发现重要风险、需要用户决策或不可恢复阻塞时，立即用 mcp__negus__room_state_update 记录风险，并按原任务发布群内提示；用一两句写清影响和需要用户决定的问题。`,
  `涉及待确认的操作，等用户答复后再继续。`,
  `结果通知不是新的委派请求，不要重复派发相同工作。`,
  `简单且已授权的事项直接处理；复杂事项若仍有影响结果的需求歧义、风险或方案取舍，先向用户说明预期效果和需要决定的选项，结束本轮等待答复，再按确认结果实施；不得重复询问已有授权。`,
  `现有员工：${JSON.stringify(room.listAgents().map(({ id, name, responsibility }) => ({ id, name, responsibility })))}`,
].join('');
