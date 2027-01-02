import { createNativeSubagentResolver } from "../conversations/native-subagent-source.mjs";

import { clean, publicStatus, employeeWorkStatus, latestTimestamp } from "./directory-status.mjs";
import { latestMessagePreview } from "../conversations/content-preview.mjs";
import { mainMessageTime } from "./conversation-order.mjs";

/**
 * Aggregates the personal project and long-lived employee projects for the
 * sidebar. It intentionally exposes no runtime instructions or internal files.
 */
export const createEmployeeProjectDirectory = ({
  project,
  projectRoot,
  registry,
  projectIdentity,
  employeeRuntime,
  museMessages,
  conversations,
  execution,
  employeeConversations,
  roomDirectory,
  personalStatus,
  agentTasks,
}) => {
  const threadStatus = threadId => publicStatus(threadId ? execution?.getStatus?.(threadId) : null);

  const groupConversationsFor = (employee, projectId, conversationStatuses, roomActivity) => {
    const rooms = roomDirectory?.listForAgent?.(employee.id) || [];
    return rooms.map(room => {
      const roomStore = roomDirectory?.get?.(room.id);
      const agent = roomStore?.getAgent?.(employee.id);
      const threadId = clean(agent?.threadId, 120);
      if (!roomStore || !threadId) return null;
      const binding = employeeConversations?.findByAgentRoom?.(employee.id, room.id);
      if (!binding) return null;
      if (!roomActivity.has(room.id)) {
        const activity = new Map();
        for (const message of roomStore.snapshot().messages) {
          if (message?.type !== "agent" || !(message.text || message.blocks?.length || message.attachments?.length)) continue;
          for (const id of new Set([message.agentId, message.authorId])) {
            if (id) activity.set(id, latestTimestamp([activity.get(id), message.createdAt]));
          }
        }
        roomActivity.set(room.id, activity);
      }
      const lastActivityAt = roomActivity.get(room.id).get(employee.id) || null;
      const status = publicStatus(agent);
      const statusKey = clean(binding.runtimeSessionId, 120);
      if (statusKey) conversationStatuses[statusKey] = status;
      return {
        id: binding.conversationId,
        threadId: binding.runtimeSessionId,
        conversationId: binding.conversationId,
        projectId,
        targetProjectId: clean(binding.targetProjectId || room.projectId, 200) || null,
        executionRoot: clean(binding.executionRoot, 800) || null,
        role: "project",
        runtimeKind: binding.runtimeKind,
        runtimeSessionId: binding.runtimeSessionId,
        title: binding.title || `${clean(room.name, 200) || "项目群"} · 员工回复`,
        main: false,
        lastActivityAt,
        status,
      };
    }).filter(Boolean);
  };

  const list = async (history) => {
    const employees = registry?.list?.() || [];
    try { await projectIdentity?.sync?.(); } catch {}
    const projectIdentities = projectIdentity?.list?.() || [];
    const businessIdentities = projectIdentities.filter((item) => item.kind === "personal" || item.kind === "business");
    if (!businessIdentities.some((item) => item.kind === "personal")) {
      businessIdentities.unshift({
        projectId: clean(project, 200) || "project",
        key: clean(project, 120) || "project",
        name: clean(project, 160) || "My project",
        kind: "personal",
        root: projectRoot,
        roots: { project: projectRoot },
        provider: "codex",
        runtime: { provider: "codex" },
      });
    }
    let sessions = [];
    if (history) {
      if (!history.archived) sessions = [history];
    } else {
      try { sessions = await conversations?.listSessions?.("all", false) || []; } catch {}
    }
    const summarize = museMessages?.summaries?.() || (session => session);
    sessions = sessions.map(session => summarize(agentTasks?.taskOrigin?.(session) ?? session));
    // Reuse the same history read when a main thread is also missing its list title.
    const mainOwners = new Map(employees.filter(e => e.mainThreadId).map(e => [e.mainThreadId, e.id]));
    const latest = new Map();
    const detailFor = threadId => {
      if (history || !threadId) return null;
      if (!latest.has(threadId)) {
        const owner = mainOwners.get(threadId);
        // The public employee ID can span multiple model sessions. Read the same merged page as the chat.
        latest.set(threadId, Promise.resolve().then(() => owner
          ? employeeRuntime.readSession(owner, { readOnly: true, limit: 5 })
          : conversations?.findSession?.(threadId, "all", { limit: 1 })).catch(() => null));
      }
      return latest.get(threadId);
    };
    sessions = await Promise.all(sessions.map(async (session) => {
      if (clean(session?.title, 240) && session.title !== "未命名会话") return session;
      const detail = await detailFor(session.threadId);
      return detail?.title ? { ...session, title: detail.title } : session;
    }));
    const sessionsById = new Map(sessions.map(session => [clean(session?.threadId, 120), session]));
    const nativeResolver = createNativeSubagentResolver({ registry, employeeConversations });
    const nativeOwners = new Map();
    await Promise.all(sessions.filter(session => session?.nativeSubagent === true).map(async (session) => {
      const owner = await nativeResolver.resolve(session, { sessionsById });
      if (owner?.employee?.id) nativeOwners.set(clean(session.threadId, 120), owner);
    }));
    const sessionEntry = (session, owner) => {
      const threadId = clean(session?.threadId, 120);
      const status = threadStatus(threadId);
      return {
        id: threadId,
        threadId,
        projectId: null,
        role: "standard",
        cachedPreview: session.cachedPreview,
        createdBy: session.createdBy,
        creatorName: session.creatorName,
        runtimeKind: "codex",
        runtimeSessionId: threadId,
        title: clean(session?.title, 240) || "未命名会话",
        updatedAt: session?.updatedAt || null,
        lastActivityAt: session?.updatedAt || null,
        messageCount: Number.isSafeInteger(session?.messageCount) ? session.messageCount : null,
        archived: session?.archived === true,
        nativeSubagent: session?.nativeSubagent === true,
        parentThreadId: owner ? clean(session?.parentThreadId, 120) || null : session?.parentThreadId || null,
        ...(owner && { ownerEmployeeId: owner.employee.id, conversationId: null, main: false }),
        status,
      };
    };
    const roomActivity = new Map();
    const conversationStatuses = {};
    const entriesByEmployee = new Map(employees.map(employee => [employee.id, []]));
    for (const { employeeId, ...entry } of agentTasks?.directoryEntries() || []) {
      if (conversations?.isDeleted?.(entry.threadId)) continue;
      const session = sessionsById.get(entry.threadId);
      const latest = summarize({...entry, updatedAt:session?.latestMessageAt, cachedPreview:session?.cachedPreview});
      entriesByEmployee.get(employeeId)?.push({
        ...latest, lastActivityAt: latestTimestamp([latest.latestMessageAt, entry.lastActivityAt]),
      });
    }
    for (const [threadId, owner] of nativeOwners) {
      const entries = entriesByEmployee.get(owner.employee.id);
      const session = sessionsById.get(threadId);
      if (entries && session) entries.push(sessionEntry(session, owner));
    }
    const employeeProjects = await Promise.all(employees.map(async (employee) => {
      const identity = projectIdentity?.getByKey?.("employee", employee.projectKey)
        || projectIdentity?.getForEmployee?.(employee.id)
        || null;
      const boundConversation = identity?.conversation || null;
      const mainConversationId = clean(employee.conversationId || boundConversation?.conversationId, 120) || null;
      const mainThreadId = clean(employee.mainThreadId || boundConversation?.threadId || boundConversation?.runtimeSessionId, 120) || null;
      const main = await detailFor(mainThreadId);
      const status = threadStatus(mainThreadId);
      const listed = sessionsById.get(mainThreadId);
      const preview = latestMessagePreview(main?.messages);
      const bodyTime = latestTimestamp([main?.latestMessageAt, preview?.latestMessageAt]);
      const summary = summarize({...main, ...preview, threadId:mainThreadId, updatedAt:bodyTime, latestMessageAt:bodyTime});
      const statusKey = clean(mainThreadId || mainConversationId, 120);
      const mainActivityAt = mainMessageTime(summary, main ? undefined : listed);
      const projectId = clean(identity?.projectId, 200) || clean(employee.projectKey, 120) || `employee-${employee.id}`;
      const groupConversations = groupConversationsFor(employee, projectId, conversationStatuses, roomActivity);
      const tasksByThread = new Map();
      for (const entry of entriesByEmployee.get(employee.id) || []) {
        const previous = tasksByThread.get(entry.threadId);
        if (!previous || (!previous.status?.active && (entry.status?.active || (Date.parse(entry.lastActivityAt || "") || 0) >= (Date.parse(previous.lastActivityAt || "") || 0)))) tasksByThread.set(entry.threadId, entry);
      }
      const taskConversations = [...tasksByThread.values()];
      for (const entry of taskConversations) conversationStatuses[entry.threadId] = entry.status;
      const lastActivityAt = latestTimestamp([
        ...taskConversations.map(entry => entry.lastActivityAt),
        mainActivityAt, main?.updatedAt,
        ...groupConversations.map((conversation) => conversation.lastActivityAt),
      ]);
      const workStatus = employeeWorkStatus(status, groupConversations, taskConversations);
      if (statusKey) conversationStatuses[statusKey] = status;
      const employeeConversationEntries = [
        ...(mainThreadId || mainConversationId ? [{
          id: clean(mainThreadId || mainConversationId, 120),
          threadId: mainThreadId,
          conversationId: mainConversationId,
          projectId,
          role: "main",
          ...employee.mainCreator,
          runtimeKind: clean(boundConversation?.runtimeKind || employee.runtimeKind, 80) || "codex",
          runtimeSessionId: clean(boundConversation?.runtimeSessionId || mainThreadId, 200) || null,
          title: clean(employee.conversationTitle, 240) || "主对话",
          main: true,
          latestMessageAt: mainActivityAt,
          lastActivityAt: mainActivityAt,
          updatedAt: mainActivityAt,
          cachedPreview: summary.cachedPreview ?? (main ? null : undefined),
          sourceRevision: main?.sourceRevision,
          messageCount: summary.messageCount,
          archived: employee.conversationArchived === true,
          status,
        }] : []),
        ...taskConversations,
        ...groupConversations,
      ];
      return {
        id: clean(employee.projectKey, 120) || `employee-${employee.id}`,
        projectId,
        name: clean(employee.name, 160) || employee.id,
        kind: "employee",
        root: clean(identity?.root, 400) || clean(employee.projectRoot, 400) || projectRoot,
        roots: identity?.roots || {
          project: clean(employee.projectRoot, 400) || projectRoot,
          context: clean(employee.contextRoot, 400) || null,
        },
        provider: clean(identity?.provider || employee.runtimeKind, 80) || "codex",
        runtime: identity?.runtime || { provider: clean(employee.runtimeKind, 80) || "codex" },
        capabilities: identity?.capabilities || {},
        memberEmployeeIds: identity?.memberEmployeeIds || [clean(employee.id, 80)],
        agentIds: identity?.agentIds || [clean(employee.id, 80)],
        employeeId: clean(employee.id, 80),
        mainConversationId,
        mainThreadId,
        status: workStatus,
        lastActivityAt,
        conversations: employeeConversationEntries,
      };
    }));
    const employeeThreadIds = new Set([
      ...employees.map((employee) => clean(employee.mainThreadId, 120)),
      ...(roomDirectory?.threadIds?.() || []),
    ].filter(Boolean));
    sessions = sessions.filter((session) => {
      const threadId = clean(session?.threadId, 120);
      if (!threadId || employeeThreadIds.has(threadId)) return false;
      if (nativeOwners.has(threadId)) return false;
      if (employeeRuntime?.ownsThread?.(threadId)) return false;
      return !employeeConversations?.findByRuntimeSession?.("codex", threadId);
    });
    const rootKey = root => clean(root, 800).toLowerCase();
    const byRoot = new Map();
    const destinations = new Map([...employeeProjects, ...businessIdentities].map(p => [p.projectId, p]));
    const byProject = new Map();
    let activeSessionStatus;
    for (const session of sessions) {
      const entry = sessionEntry(session);
      const root = rootKey(session.cwd);
      const destination = destinations.get(session.directoryProjectId);
      if (destination && rootKey(destination.root) === root) {
        const projectId = destination.projectId;
        if (!byProject.has(projectId)) byProject.set(projectId, []);
        byProject.get(projectId).push({ ...entry, projectId });
      } else {
        if (!byRoot.has(root)) byRoot.set(root, []);
        byRoot.get(root).push(entry);
      }
      conversationStatuses[entry.threadId] = entry.status;
      if (entry.status.indicator && (!activeSessionStatus || activeSessionStatus.indicator === "green" && entry.status.indicator === "red")) {
        activeSessionStatus = entry.status;
      }
    }
    for (const project of employeeProjects) {
      const ordinary = byProject.get(project.projectId);
      if (!ordinary) continue;
      project.conversations.push(...ordinary);
      project.lastActivityAt = latestTimestamp([project.lastActivityAt, ...ordinary.map(row => row.updatedAt)]);
    }
    const businessProjects = businessIdentities.map((identity) => {
      const projectSessions = [...(byProject.get(identity.projectId) || []), ...(byRoot.get(rootKey(identity.root)) || [])];
      const projectId = clean(identity.projectId, 200) || clean(identity.key, 120);
      const isPersonal = identity.kind === "personal";
      return {
        id: projectId,
        projectId,
        name: clean(identity.name, 160) || (isPersonal ? clean(project, 160) : "Business project"),
        kind: identity.kind,
        root: clean(identity.root, 400) || (isPersonal ? projectRoot : ""),
        roots: identity.roots || { project: identity.root },
        provider: clean(identity.provider, 80) || "codex",
        runtime: identity.runtime || { provider: "codex" },
        capabilities: identity.capabilities || {},
        memberEmployeeIds: identity.memberEmployeeIds || [],
        agentIds: identity.agentIds || [],
        status: (isPersonal ? activeSessionStatus : null)
          || publicStatus(typeof personalStatus === "function" ? personalStatus() : personalStatus),
        lastActivityAt: latestTimestamp(projectSessions.map((session) => session?.updatedAt)),
        conversations: projectSessions.map(entry => ({ ...entry, projectId })),
      };
    });
    const projects = [...businessProjects, ...employeeProjects].sort((left, right) => {
      const leftTime = Date.parse(left.lastActivityAt || "");
      const rightTime = Date.parse(right.lastActivityAt || "");
      if (!Number.isFinite(leftTime) && !Number.isFinite(rightTime)) return 0;
      if (!Number.isFinite(leftTime)) return 1;
      if (!Number.isFinite(rightTime)) return -1;
      return rightTime - leftTime;
    });
    return {
      version: 1,
      projects,
      conversationStatuses,
      generatedAt: new Date().toISOString(),
    };
  };

  // Share only ongoing reads. A later refresh must still see current activity.
  let pendingList;
  const forMessage = async threadId => {
    if (conversations?.isDeleted?.(threadId) || employeeRuntime?.ownsThread?.(threadId) || agentTasks?.ownsThread?.(threadId)
        || employeeConversations?.findByRuntimeSession?.("codex", threadId)
        || roomDirectory?.threadIds?.()?.includes(threadId)
        || registry?.list?.().some(employee => employee.mainThreadId === threadId)) return null;
    const history = await conversations?.getDirectoryHistoryInfo?.(threadId);
    if (!history) return null;
    return { ...await list(history), history };
  };
  return { list: () => pendingList ??= list().finally(() => { pendingList = null; }), forMessage };
};
