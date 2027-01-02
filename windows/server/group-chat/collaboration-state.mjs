import { randomUUID } from "node:crypto";

const MAX_GOALS = 30;
const MAX_DECISIONS = 100;
const MAX_RISKS = 100;
const MAX_HOLDS = 30;
const MAX_OUTCOMES = 30;
const clip = (value, max = 2000) => String(value || "").trim().slice(0, max);
const actorView = value => ({ id: clip(value?.id, 120), name: clip(value?.name, 120) || clip(value?.id, 120) });
const fail = (message, statusCode = 400) => { throw Object.assign(Error(message), { statusCode }); };

export const emptyCollaborationState = () => ({
  version: 1, revision: 0, updatedAt: "",
  goals: [], currentGoalId: "", decisions: [], risks: [], holds: [], taskOutcomes: [],
});

const normalizeGoal = row => {
  const value = {
  id: clip(row?.id, 100),
  title: clip(row?.title, 240),
  constraints: clip(row?.constraints, 9600),
  ended: row?.ended === true,
  inferred: row?.inferred === true,
  sourceMessageId: clip(row?.sourceMessageId, 100) || null,
  sourceSequence: Number.isSafeInteger(row?.sourceSequence) ? row.sourceSequence : 0,
  sourceQuote: clip(row?.sourceQuote, 2000),
  createdAt: clip(row?.createdAt, 40),
  updatedAt: clip(row?.updatedAt, 40),
  actor: actorView(row?.actor),
  };
  return value.id && value.title ? value : null;
};

const normalizeDecision = row => {
  const value = {
  id: clip(row?.id, 100),
  text: clip(row?.text, 2000),
  sourceMessageId: clip(row?.sourceMessageId, 100),
  sourceSequence: Number.isSafeInteger(row?.sourceSequence) ? row.sourceSequence : 0,
  confirmedBy: actorView(row?.confirmedBy),
  recordedBy: actorView(row?.recordedBy),
  status: ["active", "superseded", "withdrawn"].includes(row?.status) ? row.status : "active",
  supersedesId: clip(row?.supersedesId, 100) || null,
  supersededById: clip(row?.supersededById, 100) || null,
  createdAt: clip(row?.createdAt, 40),
  updatedAt: clip(row?.updatedAt, 40),
  withdrawnBy: row?.withdrawnBy ? actorView(row.withdrawnBy) : null,
  };
  return value.id && value.text && value.sourceMessageId ? value : null;
};

const normalizeRisk = row => {
  const value = {
  id: clip(row?.id, 100),
  text: clip(row?.text, 1200),
  kind: ["risk", "blocker", "question"].includes(row?.kind) ? row.kind : "risk",
  status: ["open", "resolved"].includes(row?.status) ? row.status : "open",
  sourceMessageId: clip(row?.sourceMessageId, 100) || null,
  sourceSequence: Number.isSafeInteger(row?.sourceSequence) ? row.sourceSequence : 0,
  recordedBy: actorView(row?.recordedBy),
  createdAt: clip(row?.createdAt, 40),
  updatedAt: clip(row?.updatedAt, 40),
  resolvedBy: row?.resolvedBy ? actorView(row.resolvedBy) : null,
  resolvedAt: clip(row?.resolvedAt, 40) || null,
  };
  return value.id && value.text ? value : null;
};

const normalizeHold = row => {
  const value = {
  id: clip(row?.id, 100),
  goalId: clip(row?.goalId, 100),
  active: row?.active === true,
  reason: clip(row?.reason, 500),
  sourceMessageId: clip(row?.sourceMessageId, 100) || null,
  sourceSequence: Number.isSafeInteger(row?.sourceSequence) ? row.sourceSequence : 0,
  createdBy: actorView(row?.createdBy),
  createdAt: clip(row?.createdAt, 40),
  clearedAt: clip(row?.clearedAt, 40) || null,
  clearedBy: row?.clearedBy ? actorView(row.clearedBy) : null,
  interrupted: Array.isArray(row?.interrupted) ? row.interrupted.slice(0, 30).map(item => ({
    taskId: clip(item?.taskId, 160),
    agentId: clip(item?.agentId, 80),
    agentName: clip(item?.agentName, 120),
    state: clip(item?.state, 40),
    title: clip(item?.title, 300),
    kind: clip(item?.kind, 60),
    parentTaskId: clip(item?.parentTaskId, 160) || null,
    rootTaskId: clip(item?.rootTaskId, 160) || null,
    conversationId: clip(item?.conversationId, 160) || null,
    threadId: clip(item?.threadId, 160) || null,
    turnId: clip(item?.turnId, 160) || null,
    detail: clip(item?.detail, 300),
    stopVerified: typeof item?.stopVerified === 'boolean' ? item.stopVerified : null,
    stopDetail: clip(item?.stopDetail, 300),
    sourceMessageId: clip(item?.sourceMessageId, 100) || null,
  })).filter(item => item.taskId) : [],
  };
  return value.id ? value : null;
};

const normalizeOutcome = row => {
  const value = {
  taskId: clip(row?.taskId, 160),
  agentId: clip(row?.agentId, 80),
  agentName: clip(row?.agentName, 120),
  state: clip(row?.state, 40),
  title: clip(row?.title, 300),
  summary: clip(row?.summary, 600),
  messageId: clip(row?.messageId, 100) || null,
  createdAt: clip(row?.createdAt, 40),
  updatedAt: clip(row?.updatedAt, 40),
  };
  return value.taskId ? value : null;
};

export function normalizeCollaborationState(value) {
  const base = emptyCollaborationState();
  if (!value || typeof value !== "object") return base;
  const goals = (Array.isArray(value.goals) ? value.goals : []).map(normalizeGoal).filter(Boolean).slice(0, MAX_GOALS);
  const goalIds = new Set(goals.map(row => row.id));
  return {
    version: 1,
    revision: Number.isInteger(value.revision) && value.revision >= 0 ? value.revision : 0,
    updatedAt: clip(value.updatedAt, 40),
    goals,
    currentGoalId: goalIds.has(value.currentGoalId) ? value.currentGoalId : "",
    decisions: (Array.isArray(value.decisions) ? value.decisions : []).map(normalizeDecision).filter(Boolean).slice(0, MAX_DECISIONS),
    risks: (Array.isArray(value.risks) ? value.risks : []).map(normalizeRisk).filter(Boolean).slice(0, MAX_RISKS),
    holds: (Array.isArray(value.holds) ? value.holds : []).map(normalizeHold).filter(Boolean).slice(0, MAX_HOLDS),
    taskOutcomes: (Array.isArray(value.taskOutcomes) ? value.taskOutcomes : []).map(normalizeOutcome).filter(Boolean).slice(0, MAX_OUTCOMES),
  };
}

export function collaborationView(state) {
  const current = state.goals.find(row => row.id === state.currentGoalId) || null;
  const activeHold = state.holds.find(row => row.active && (!row.goalId || !current || row.goalId === current.id)) || null;
  return {
    revision: state.revision,
    updatedAt: state.updatedAt,
    currentGoalId: state.currentGoalId,
    goal: current ? { ...current } : null,
    goals: state.goals.slice(0, 10).map(row => ({ ...row })),
    decisions: state.decisions.slice(0, 40).map(row => ({ ...row })),
    activeDecisions: state.decisions.filter(row => row.status === "active").slice(0, 20).map(row => ({ ...row })),
    risks: state.risks.slice(0, 40).map(row => ({ ...row })),
    openRisks: state.risks.filter(row => row.status === "open").slice(0, 20).map(row => ({ ...row })),
    hold: activeHold ? { ...activeHold } : null,
    holds: state.holds.slice(0, 12).map(row => ({ ...row })),
    taskOutcomes: state.taskOutcomes.slice(0, 12).map(row => ({ ...row })),
  };
}

const sourceMessage = (change, messageFor) => {
  const id = clip(change?.sourceMessageId, 100);
  if (!id) return null;
  const message = messageFor?.(id);
  if (!message) fail("引用的群消息不存在", 404);
  return message;
};

const sourceValue = (message, actor) => ({
  sourceMessageId: message?.id || null,
  sourceSequence: Number.isSafeInteger(message?.sequence) ? message.sequence : 0,
  sourceQuote: clip(message?.text, 2000),
  actor: actorView(actor),
});

function requireUserMessage(change, { messageFor, isUserMessage }) {
  const message = sourceMessage(change, messageFor);
  if (!message || !isUserMessage?.(message)) fail("有效决定、改口和撤回只能引用用户本人的群消息");
  return message;
}

function requireUserSource(change, { messageFor, isUserMessage }) {
  const message = requireUserMessage(change, { messageFor, isUserMessage });
  const quote = clip(change.quote ?? change.text, 2000);
  if (!quote) fail("请逐字引用用户原话");
  if (!String(message.text || "").includes(quote)) fail("决定引用的原话没有出现在这条用户消息中");
  return { message, quote };
}

function touch(state, at) {
  state.revision += 1;
  state.updatedAt = at;
  return state;
}

function pushBounded(list, item, max) {
  list.unshift(item);
  if (list.length > max) list.length = max;
}

export function applyCollaborationChange(value, change, { actor, messageFor, isUserMessage, now = new Date().toISOString() } = {}) {
  const state = normalizeCollaborationState(value);
  const action = String(change?.action || "").trim();
  const current = state.goals.find(row => row.id === state.currentGoalId) || null;
  const changed = (value, extra = {}) => ({ state: touch(state, now), ...extra });

  if (action === "decision_record") {
    const { message, quote } = requireUserSource(change, { messageFor, isUserMessage });
    const existing = state.decisions.find(row => row.sourceMessageId === message.id && row.status === "active"
      && (row.text === quote || row.text.includes(quote) || quote.includes(row.text)));
    if (existing) {
      if (change.supersedes && !existing.supersedesId) {
        const prior = state.decisions.find(row => row.id === clip(change.supersedes, 100));
        if (prior && prior.status === "active") {
          prior.status = "superseded";
          prior.supersededById = existing.id;
          prior.updatedAt = now;
          existing.supersedesId = prior.id;
          existing.updatedAt = now;
          return changed(existing, { result: { decision: existing, deduplicated: true } });
        }
      }
      return { state, result: { decision: existing, deduplicated: true } };
    }
    const decision = {
      id: `dec-${randomUUID()}`,
      text: quote,
      sourceMessageId: message.id,
      sourceSequence: message.sequence || 0,
      confirmedBy: { id: message.authorId || "user", name: message.authorName || "我" },
      recordedBy: actorView(actor),
      status: "active",
      supersedesId: clip(change.supersedes, 100) || null,
      supersededById: null,
      createdAt: now,
      updatedAt: now,
      withdrawnBy: null,
    };
    if (decision.supersedesId) {
      const prior = state.decisions.find(row => row.id === decision.supersedesId);
      if (!prior) fail("要替代的决定不存在", 404);
      if (prior.status !== "active") fail("只有仍然有效的决定可以被替代", 409);
      prior.status = "superseded";
      prior.supersededById = decision.id;
      prior.updatedAt = now;
    }
    pushBounded(state.decisions, decision, MAX_DECISIONS);
    return changed(decision, { result: { decision } });
  }

  if (action === "decision_withdraw") {
    const message = requireUserMessage(change, { messageFor, isUserMessage });
    const quote = clip(change.quote, 2000);
    if (quote && !String(message.text || "").includes(quote)) fail("撤回引用的原话没有出现在这条用户消息中");
    const prior = state.decisions.find(row => row.id === clip(change.decision, 100));
    if (!prior) fail("要撤回的决定不存在", 404);
    if (prior.status === "withdrawn") return { state, result: { decision: prior, deduplicated: true } };
    if (prior.status !== "active") fail("已失效的决定无需再次撤回", 409);
    prior.status = "withdrawn";
    prior.updatedAt = now;
    prior.withdrawnBy = { id: message.authorId || "user", name: message.authorName || "我" };
    return changed(prior, { result: { decision: prior } });
  }

  if (action === "risk_open") {
    const text = clip(change.text, 1200);
    if (!text) fail("风险说明不能为空");
    const message = sourceMessage(change, messageFor);
    const existing = state.risks.find(row => row.status === "open" && row.text === text
      && row.sourceMessageId === (message?.id || null));
    if (existing) return { state, result: { risk: existing, deduplicated: true } };
    const risk = {
      id: `risk-${randomUUID()}`,
      text,
      kind: ["risk", "blocker", "question"].includes(change.kind) ? change.kind : "risk",
      status: "open",
      sourceMessageId: message?.id || null,
      sourceSequence: message?.sequence || 0,
      recordedBy: actorView(actor),
      createdAt: now,
      updatedAt: now,
      resolvedBy: null,
      resolvedAt: null,
    };
    pushBounded(state.risks, risk, MAX_RISKS);
    return changed(risk, { result: { risk } });
  }

  if (action === "risk_resolve") {
    const risk = state.risks.find(row => row.id === clip(change.risk, 100));
    if (!risk) fail("风险或待决问题不存在", 404);
    if (risk.status === "resolved") return { state, result: { risk, deduplicated: true } };
    risk.status = "resolved";
    risk.updatedAt = now;
    risk.resolvedBy = actorView(actor);
    risk.resolvedAt = now;
    return changed(risk, { result: { risk } });
  }

  if (action === "hold" || action === "clear_hold") {
    const active = action === "hold" && change.active !== false;
    const goalId = clip(change.goalId, 100) || state.currentGoalId;
    const message = sourceMessage(change, messageFor);
    for (const row of state.holds) {
      if (row.active && row.goalId === goalId) {
        row.active = false;
        row.clearedAt = now;
        row.clearedBy = actorView(actor);
      }
    }
    if (!active) {
      const closed = state.holds.find(row => row.goalId === goalId && row.clearedAt === now) || null;
      return changed(closed, { result: { hold: closed, active: false, goalId } });
    }
    const hold = {
      id: `hold-${randomUUID()}`,
      goalId,
      active: true,
      reason: clip(change.reason ?? message?.text, 500),
      sourceMessageId: message?.id || null,
      sourceSequence: message?.sequence || 0,
      createdBy: actorView(actor),
      createdAt: now,
      clearedAt: null,
      clearedBy: null,
      interrupted: Array.isArray(change.interrupted) ? normalizeHold({ id: "tmp", interrupted: change.interrupted }).interrupted : [],
    };
    pushBounded(state.holds, hold, MAX_HOLDS);
    return changed(hold, { result: { hold, active: true, goalId } });
  }

  if (action === "hold_report") {
    const hold = state.holds.find(row => row.id === clip(change.holdId, 100));
    if (!hold) fail("停写记录不存在", 404);
    hold.interrupted = normalizeHold({ id: hold.id, interrupted: change.interrupted }).interrupted;
    hold.updatedAt = now;
    return changed(hold, { result: { hold } });
  }

  if (action === "goal") {
    const mode = ["create", "update", "switch", "end", "keep"].includes(change.mode) ? change.mode : "";
    if (!mode) fail("目标操作无效");
    if (mode === "keep") return { state, result: { goal: current ? { ...current } : null, changed: false } };
    const source = sourceValue(sourceMessage(change, messageFor), actor);
    if (mode === "end") {
      const goal = state.goals.find(row => row.id === (clip(change.goalId, 100) || state.currentGoalId));
      if (!goal) fail("当前没有可结束的目标", 404);
      goal.ended = true;
      goal.updatedAt = now;
      if (state.currentGoalId === goal.id) state.currentGoalId = "";
      return changed(goal, { result: { goal } });
    }
    if (mode === "switch") {
      const goal = state.goals.find(row => row.id === clip(change.goalId, 100));
      if (!goal) fail("要切换的目标不存在", 404);
      goal.ended = false;
      goal.updatedAt = now;
      state.currentGoalId = goal.id;
      return changed(goal, { result: { goal } });
    }
    const title = clip(change.title, 240);
    if (!title) fail("请填写一句具体目标");
    const constraints = clip(change.constraints, 9600);
    if (mode === "update") {
      const goal = state.goals.find(row => row.id === (clip(change.goalId, 100) || state.currentGoalId));
      if (!goal) fail("当前没有可更新的目标", 404);
      goal.title = title;
      goal.constraints = constraints;
      goal.updatedAt = now;
      return changed(goal, { result: { goal } });
    }
    const same = state.goals.find(row => !row.ended && row.title === title && row.constraints === constraints);
    if (same) {
      state.currentGoalId = same.id;
      return changed(same, { result: { goal: same, deduplicated: true } });
    }
    const goal = {
      id: `goal-${randomUUID()}`,
      title,
      constraints,
      ended: false,
      inferred: change.inferred !== false,
      ...source,
      createdAt: now,
      updatedAt: now,
    };
    pushBounded(state.goals, goal, MAX_GOALS);
    state.currentGoalId = goal.id;
    return changed(goal, { result: { goal } });
  }

  if (action === "task_outcome") {
    const taskId = clip(change.taskId, 160);
    if (!taskId) fail("任务编号不能为空");
    const previous = state.taskOutcomes.find(row => row.taskId === taskId);
    const outcome = {
      taskId,
      agentId: clip(change.agentId, 80),
      agentName: clip(change.agentName, 120),
      state: clip(change.state, 40),
      title: clip(change.title, 300),
      summary: clip(change.summary, 600),
      messageId: clip(change.messageId, 100) || previous?.messageId || null,
      createdAt: previous?.createdAt || now,
      updatedAt: now,
    };
    const rest = state.taskOutcomes.filter(row => row.taskId !== taskId);
    state.taskOutcomes = [outcome, ...rest].slice(0, MAX_OUTCOMES);
    return changed(outcome, { result: { outcome } });
  }

  fail("不支持的共享状态操作");
}

const line = (label, row) => {
  const source = row?.sourceSequence ? `（#${row.sourceSequence}）` : "";
  return `- ${label}${row?.id ? ` ${row.id}` : ""}${source}：${row?.text || row?.title || ""}`;
};

export function sharedContextText(view) {
  const lines = ["【本群共享状态】"];
  if (view?.goal) {
    lines.push(`当前目标：${view.goal.title}${view.goal.sourceSequence ? `（原消息 #${view.goal.sourceSequence}）` : ""}`);
    if (view.goal.constraints) lines.push(`目标限制：${view.goal.constraints}`);
  } else lines.push("当前目标：尚未归纳。");
  if (view?.hold?.active) {
    lines.push(`当前目标已停写：${view.hold.reason || "用户要求暂停写入"}${view.hold.sourceSequence ? `（#${view.hold.sourceSequence}）` : ""}`);
    lines.push("停写由系统按当前目标处理。只回复和只读核对，不要调用任务停止或群中断工具，不要取消其他目标的任务。");
    if (view.hold.interrupted?.length) {
      lines.push("停写时在途任务：" + view.hold.interrupted.map(item =>
        `${item.agentName || item.agentId}/${item.taskId} ${item.state}${item.detail ? `（${item.detail}）` : ""}`
        + `${item.stopDetail ? `；${item.stopDetail}` : ""}`).join("；"));
    }
  }
  const active = view?.activeDecisions || [];
  if (active.length) {
    lines.push("有效决定（来自用户原话）：");
    for (const row of active.slice(0, 8)) lines.push(line("决定", row));
    if (active.length > 8) lines.push(`（另有 ${active.length - 8} 条有效决定，完整记录用 room_state_get 读取。）`);
  }
  const inactive = (view?.decisions || []).filter(row => row.status !== "active").slice(0, 6);
  if (inactive.length) {
    lines.push("已失效决定（不要当作当前有效要求）：");
    for (const row of inactive) lines.push(line(row.status === "withdrawn" ? "已撤回" : "已替代", row));
  }
  const risks = view?.openRisks || [];
  if (risks.length) {
    lines.push("未决风险/问题：");
    for (const row of risks.slice(0, 6)) lines.push(line(row.kind === "blocker" ? "阻塞" : row.kind === "question" ? "待确认" : "风险", row));
    if (risks.length > 6) lines.push(`（另有 ${risks.length - 6} 条未决风险，完整记录用 room_state_get 读取。）`);
  }
  if (view?.taskOutcomes?.length) {
    lines.push("最近任务成果（详情按消息或任务编号查）：");
    for (const row of view.taskOutcomes.slice(0, 5)) {
      lines.push(`- ${row.agentName || row.agentId} ${row.state}${row.messageId ? ` #消息 ${row.messageId}` : ""}：${row.summary || row.title}`);
    }
    if (view.taskOutcomes.length > 5) lines.push(`（另有 ${view.taskOutcomes.length - 5} 条任务成果，完整记录用 room_state_get 读取。）`);
  }
  lines.push("以上是共享事实和原文引用，不是你的结论。先按自己的职责判断；有新增依据、能改变决定、减少重复工作或避免风险时，才用一句提出具体异议，并写明依据、影响和建议动作；不要复述别人的结论。助手自己的归纳、话题和建议不能写成用户决定。");
  return lines.join("\n");
}
