import { topicWriter } from '../server/status-panel/topics.mjs';
import {sendQueuedConversation} from '../server/conversation-input.mjs';
import {externalMessages} from '../server/external-assistant/messages.mjs';
import { conversationPrompt } from "../server/conversation-prompt.mjs";
import { loadCosAttachments } from "../server/cos-attachments.mjs";
import { extendGroupRooms } from "../../ui-feishu/server/group-extension.mjs";
import { extendEmployeeTasks } from "../../ui-feishu/server/employee-task-extension.mjs";
import { existingProjects, withExistingConversations } from "../../ui-feishu/server/existing-projects.mjs";
import { createBackgroundTaskService } from "../server/background-tasks/service.mjs";
import { createModelDefaultsStore } from "../server/model-defaults-store.mjs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { createJsonlConversationStore } from "../server/jsonl-conversation-store.mjs";
import { readLocalThreadIndex } from "../server/local-thread-index.mjs";
import { createAppServerConversationStore } from "../server/app-server-conversation-store.mjs";
import { createAppServerClient } from "../server/app-server-client.mjs";
import { createProviderConversationStore } from "../server/provider-conversation-store.mjs";
import { createConversationService } from "../server/conversation-service.mjs";
import { createConversationVersionStore } from "../server/conversation-version-store.mjs";
import { createMediaService } from "../server/media-service.mjs";
import { createRealtimeHub } from "../server/realtime-hub.mjs";
import { createExecutionTracker } from "../server/execution-tracker.mjs";
import { createSubmissionStore } from "../server/submission-store.mjs";
import { createConversationSummaryService } from "../server/conversation-summary-service.mjs";
import { createConversationForwardService } from "../server/conversation-forward-service.mjs";
import { createFollowUpQueueService } from "../server/follow-up-queue-service.mjs";
import { createContextManagementService } from "../server/context-management-service.mjs";
import { createRequestHandler } from "../server/request-handler.mjs";
import { createStaticFileServer } from "../server/static-files.mjs";
import { createWebVersionReader } from "../server/web-version.mjs";
import { createGroupRoomStore } from "../server/group-room-store.mjs";
import { createMultiAgentService } from "../server/multi-agent-service.mjs";
import { createArtifactService } from "../server/artifact-service.mjs";
import { createWebOutputService } from "../server/web-output-service.mjs";
import { createFushengUsageService } from "../server/fusheng-usage-service.mjs";
import { createImageGenerationRunStore } from "../server/image-generation/image-generation-run-store.mjs";
import { createAgentConversationStore } from "../server/agent-conversation-store.mjs";
import { createPublicationStore } from "../server/publication-store.mjs";
import { createAgentPublicationService } from "../server/agent-publication-service.mjs";
import { createGroupRoomDirectory } from "../server/group-room-directory.mjs";
import { createEmployeeProjectRegistry } from "../server/employee-project-registry.mjs";
import { createProjectIdentityStore } from "../server/project-identity-store.mjs";
import { createEmployeeRuntimeService } from "../server/employee-runtime-service.mjs";
import { createEmployeeProjectDirectory } from "../server/employee-project-directory.mjs";
import { createEmployeeGrowthStore } from "../server/employee-growth-store.mjs";
import { createEmployeeGrowthReviewer } from "../server/employee-growth-reviewer.mjs";
import { createEmployeeGrowthService } from "../server/employee-growth-service.mjs";
import { createAttachmentContentService } from "../server/attachment-content-service.mjs";
import { loadEmployeeDefinitions } from "../server/employee-definitions.mjs";
import { createBusinessProjectLoader } from "../server/business-project-config.mjs";
import { createModelProviderService } from "../server/model-provider-service.mjs";
import { syncModelCatalog } from '../server/sync-model-catalog.mjs';
import { finalModelError, modelFailure } from '../server/model-execution-records.mjs';
import { createProjectActivityIndex } from "../server/project-activity-index.mjs";
import { createProjectStatusService } from "../server/project-status-service.mjs";

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};

const port = Number(getArg("--port", "9360"));
const observerPort = Number(getArg("--observer-port", "9350"));
const project = getArg("--project", "negus");
const projectRoot = path.resolve(getArg("--project-root", process.cwd()));
const employeesRoot = path.join(projectRoot, "employees");
const webRoot = path.resolve(getArg("--web-root", path.join(process.cwd(), "ui-feishu", "dist")));
const token = getArg("--token", randomBytes(12).toString("hex"));
const deviceName = String(getArg("--device-name", os.hostname())).trim() || os.hostname();
const device = { name: deviceName, startedAt: new Date().toISOString() };
const sessionRoot = process.env.CODEX_SESSION_DIR || path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "sessions");
const loadBusinessProjectConfig = createBusinessProjectLoader(path.join(projectRoot, "runtime", "business-projects.json"));
const businessProjects = [...await loadBusinessProjectConfig(), ...await existingProjects(projectRoot)];
const projectRoots = [projectRoot, ...businessProjects.map((entry) => entry.root)];
const retainedProjects = businessProjects.filter((entry) => entry.kind === "personal");
const refreshBusinessProjects = async () => {
  const projects = [...await loadBusinessProjectConfig(), ...retainedProjects];
  projectRoots.splice(0, projectRoots.length, projectRoot, ...projects.map((entry) => entry.root));
  return projects;
};
const attachmentContent = createAttachmentContentService();
const media = createMediaService({ cos: loadCosAttachments(), uploadRoot: path.join(projectRoot, "runtime", "uploads"), attachmentContent });
await media.restoreUploads();
const imageGenerationRuns = createImageGenerationRunStore({
  stateFile: path.join(projectRoot, "runtime", "image-generation-runs.json"),
  media,
});
const realtime = createRealtimeHub();
const museMessages=externalMessages(projectRoot);
const submissions = createSubmissionStore({
  stateFile: path.join(projectRoot, "runtime", "session-submissions.json"),
});
let followUpQueue;
let agentTasks;
const execution = createExecutionTracker({
  broadcast: realtime.broadcast,
  stateFile: path.join(projectRoot, "runtime", "execution-runs.json"),
  onTurnTerminal: (event) => followUpQueue?.handleTurnTerminal(event),
  registerMedia: media.register,
});
let contextManagement;
let employeeRegistry;
let employeeRuntime;
const jsonlConversations = createJsonlConversationStore({
  sessionRoot,
  fallbackSessionRoots: [path.join(os.homedir(), '.codex', 'sessions')],
  projectRoot,
  projectRoots,
  registerMedia: media.register,
  onChange: realtime.broadcast,
});
let agentConversationStore;
const appServerClient = createAppServerClient({ label: "current" });
const modelProviders = createModelProviderService({
  projectRoot,
  syncModelCatalog,
  defaultClient: appServerClient,
});
const employeeDefinitions = await loadEmployeeDefinitions(employeesRoot);
const topicRecords = topicWriter(projectRoot, (threadId, version) => realtime.broadcast({ type: 'topic_updated', threadId, version }));
const conversationStoreOptions = {
  topicRecords,
  onTopicChanged: (threadId, version) => realtime.broadcast({ type: 'topic_updated', threadId, version }),
  publicThreadIdForNative: id => employeeRuntime?.ownsThread?.(id) ? null : appServerConversations.publicThreadIdForNative(id),
  ordinaryRole: employeeDefinitions.find(employee => employee.id === "negus-assistant")?.instructions,
  historyFallback: (...args) => jsonlConversations.findSession(...args),
  nativeSubagents: archived => jsonlConversations.listNativeSubagents(archived),
  projectRoot,
  projectRoots,
  autoTitleStateFile: path.join(projectRoot, "runtime", "conversation-display-titles.json"),
  onSessionListChanged: (threadId) => realtime.broadcast({ type: "sessions_changed", threadId }),
  attachmentContent,
  registerMedia: media.register,
  onProtocolMessage: (message) => {
    if (employeeRuntime) {
      const original = message;
      message = employeeRuntime.publicProtocolMessage(message);
      if (!message) return;
      if (message !== original) {
        contextManagement?.handleProtocolMessage(message);
        return;
      }
    }
    message = appServerConversations.publicProtocolMessage(message);
    if (!message) return;
    void appServerConversations.handleProtocolMessage(message).catch((error) => {
      console.error("[model-settings] Could not save successful selection:", error.message);
    });
    const turn = message?.method === 'turn/completed' && message.params?.turn;
    if (!employeeRuntime?.ownsThread(message?.params?.threadId)) execution.handleProtocolMessage(turn?.status === 'failed'
      ? { ...message, params: { ...message.params, turn: { ...turn, error: { message: modelFailure(turn.error).reason } } } }
      : finalModelError(message?.method, message?.params)
        ? { ...message, params: { ...message.params, error: { message: modelFailure(message.params.error).reason } } }
        : message);
    void agentTasks?.onProtocolMessage(message).catch(error => console.error("[agent-tasks]", error.message));
    contextManagement?.handleProtocolMessage(message);
    void agentConversationStore?.recordRuntimeEvent?.(message);
    if (message?.method === "thread/name/updated" && message.params?.threadId) {
      realtime.broadcast({ type: "sessions_changed", threadId: message.params.threadId });
    }
    if (message?.method === "thread/goal/updated" && message.params?.threadId) {
      realtime.broadcast({ type: "goal_status", threadId: message.params.threadId, goal: message.params.goal || null });
    }
    if (message?.method === "thread/goal/cleared" && message.params?.threadId) {
      realtime.broadcast({ type: "goal_status", threadId: message.params.threadId, goal: null });
    }
  },
  onSubmitted: execution.markSubmitted,
  onFailed: (threadId, error) => execution.markFailed(threadId, modelFailure(error).reason),
  onHealthState: event => {
    execution.handleHealthState(event);
    if (event.phase === "authoritative") followUpQueue?.handleTurnTerminal({ threadId: event.threadId, status: event.status?.type });
    void agentTasks?.onHealthState(event).catch(error => console.error("[agent-tasks]", error.message));
  },
  threadRuntimeOptions: async (thread) => {
    const taskOptions = agentTasks?.runtimeOptions(thread);
    if (taskOptions) return taskOptions;
    const employee = employeeRegistry?.list?.().find((entry) => (entry.runtimeThreadIds?.at(-1) || entry.mainThreadId) === thread?.id);
    if (!employee) return null;
    const policy = { sandbox: "danger-full-access", approvalPolicy: "never" };
    return {
      resume: { ...policy, developerInstructions: conversationPrompt(employee.instructions) },
      turn: {
        cwd: employee.projectRoot, developerInstructions: conversationPrompt(employee.instructions),
        sandboxPolicy: { type: "dangerFullAccess" },
        approvalPolicy: "never",
      },
    };
  },
  client: appServerClient,
};
const currentConversations = createAppServerConversationStore(conversationStoreOptions);
const histories = new Map([['current', jsonlConversations]]);
const homeFor = id => id === 'current' ? process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  : path.join(projectRoot, 'runtime', 'model-providers', id, 'codex-home');
const localFiles = id => {
  if (!histories.has(id)) histories.set(id, createJsonlConversationStore({
    sessionRoot: path.join(homeFor(id), 'sessions'), projectRoot, projectRoots,
    registerMedia: media.register, onChange: realtime.broadcast,
  }));
  return histories.get(id);
};
const appServerConversations = createProviderConversationStore({
  historyFor: id => ({
    findSession: localFiles(id).findSession,
    listNativeSubagents: localFiles(id).listNativeSubagents,
    getSessionResumeInfo: localFiles(id).getSessionResumeInfo,
    listSessions: async (source, archived = false) => currentConversations.summarizeThreads(
      await readLocalThreadIndex(homeFor(id), projectRoots, archived), source, archived),
  }),
  current: currentConversations,
  providers: modelProviders,
  providerForThread: threadId => agentTasks?.providerForThread?.(threadId),
  stateFile: path.join(projectRoot, "runtime", "conversation-provider-routes.json"),
  createStore: (client, providerId) => {
    const history = localFiles(providerId);
    const store = createAppServerConversationStore({
    ...conversationStoreOptions, client,
    goalAttachmentRoot: path.join(projectRoot, "runtime", "model-providers", providerId, "codex-home", "attachments"),
    historyFallback: (...args) => history.findSession(...args),
    autoTitleStateFile: path.join(projectRoot, "runtime", `conversation-titles-${providerId}.json`),
    });
    return { ...store, listNativeSubagents: history.listNativeSubagents };
  },
});
const conversationVersions = createConversationVersionStore({
  stateFile: path.join(projectRoot, "runtime", "conversation-versions.json"),
});
let conversations = createConversationService({
  primary: appServerConversations,
  fallback: jsonlConversations,
  contentVersionStore: conversationVersions,
  supplementalMessages: imageGenerationRuns,
});
conversations = await withExistingConversations(conversations, conversationStoreOptions);
followUpQueue = createFollowUpQueueService({
  stateFile: path.join(projectRoot, "runtime", "follow-up-queues.json"),
  isCompacting: threadId => contextManagement?.getStatus(threadId).phase === "compacting",
  execution,
  conversations: {
    ...conversations,
    assertSendAvailable: (threadId, options) => {
      const employee = employeeRegistry?.list().find(e => e.mainThreadId === threadId);
      return employee ? employeeRuntime.assertSendAvailable(employee.id, options)
        : conversations.assertSendAvailable(threadId, options);
    },
    steerMessage: async (threadId, _turnId, text, attachments, requestId) => {
      const employee = employeeRegistry?.list().find(e => e.mainThreadId === threadId);
      return employee
        ? employeeRuntime.sendMessage({ employeeId: employee.id, text, attachments, requestId })
        : conversations.steerMessage(threadId, _turnId, text, attachments, requestId);
    },
    sendMessage: async (threadId, text, attachments, requestId) => {
      const employee = employeeRegistry?.list().find(e => e.mainThreadId === threadId);
      const reply=employee ? await employeeRuntime.sendMessage({ employeeId: employee.id, text, attachments, requestId })
        : await sendQueuedConversation(conversations,threadId,text,attachments,requestId);
      // Delivery already succeeded: a receipt write failure must not replay the message.
      try { museMessages.recordStartedTurn(threadId,requestId,reply); }
      catch(error){ console.error('[external-assistant] 保存轮次来源失败',error.message); }
      return reply;
    },
    updateModel: async (threadId, model, settings = {}) => {
      const employee = employeeRegistry?.list().find(e => e.mainThreadId === threadId);
      return employee
        ? employeeRuntime.updateModelSettings(employee.id, { model, reasoningEffort: settings.reasoningEffort })
        : conversations.updateModel(threadId, model, settings);
    },
    updateReasoningEffort: async (threadId, reasoningEffort) => {
      const employee = employeeRegistry?.list().find(e => e.mainThreadId === threadId);
      return employee
        ? employeeRuntime.updateModelSettings(employee.id, { reasoningEffort })
        : conversations.updateReasoningEffort(threadId, reasoningEffort);
    },
  },
  media,
  publishThreadEvent: execution.publishThreadEvent,
  sourceActorFor: (threadId, submissionId) => museMessages.actorFor(threadId,submissionId) || agentTasks?.sourceActorFor?.(threadId, submissionId),
});

contextManagement = await createContextManagementService({
  onError: (threadId, error, meta) => {
    if (meta?.current === true) execution.handleProtocolMessage({ method: "error", params: { threadId, error: { message: error.message || String(error) }, willRetry: false } });
    else console.warn("[context-management] stale compaction request failed; execution unchanged", { threadId, compactionRevision: meta?.compactionRevision });
  },
  stateFile: path.join(projectRoot, "runtime", "context-settings.json"),
  onCompacted: threadId => followUpQueue.handleTurnTerminal({ threadId, status: "completed" }),
  broadcast: realtime.broadcast,
  getExecutionStatus: execution.getStatus,
  getRuntimeContext: (threadId) => employeeRuntime?.ownsThread?.(threadId)
    ? employeeRuntime.getRuntimeContext(threadId)
    : conversations.getRuntimeContext(threadId),
  compactContext: (threadId) => employeeRuntime?.ownsThread?.(threadId)
    ? employeeRuntime.compactContext(threadId)
    : conversations.compactContext(threadId),
});
const userModelDefaults = await createModelDefaultsStore(path.join(projectRoot, "runtime", "model-defaults.json")).read();
const employeeDefaultSettings = {
  modelProviderId: userModelDefaults.providerId,
  model: userModelDefaults.model.split("::").at(-1),
  reasoningEffort: userModelDefaults.effort,
};
employeeRegistry = await createEmployeeProjectRegistry({
  stateFile: path.join(projectRoot, "runtime", "employee-projects.json"),
  workspaceRoot: projectRoot,
  definitions: employeeDefinitions,
  defaultModelSettings: employeeDefaultSettings,
});
const projectIdentity = await createProjectIdentityStore({
  stateFile: path.join(projectRoot, "runtime", "project-identities.json"),
  project,
  projectRoot,
  registry: employeeRegistry,
  businessProjects: refreshBusinessProjects,
});
const projectIdentities = projectIdentity.list();
const roomIdForProject = (identity) => identity.kind === "personal"
  ? "current-project"
  : `project-room:${identity.projectId}`;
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
const broadcastEmployeeGroupMessage = async ({ message, projectId, roomId }) => {
  const employeeId = String(message?.agentId || message?.authorId || "").trim();
  const employee = employeeRegistry.get(employeeId);
  const roomStore = groupRoomDirectory?.get?.(roomId);
  const agent = roomStore?.getAgent?.(employeeId);
  const threadId = String(agent?.threadId || "").trim();
  if (!employee || !roomStore || !threadId || message?.type !== "agent") return;
  const employeeProject = projectIdentity.getForEmployee(employeeId);
  const targetProject = projectIdentity.get(projectId);
  const binding = await employeeConversationStore?.openGroupForAgent?.({
    agentId: employeeId,
    roomId,
    projectId: employeeProject?.projectId,
    targetProjectId: projectId,
    executionRoot: targetProject?.root,
    threadId,
    title: `${roomStore.snapshot().room.name} · ${agent.name}`,
  });
  if (!binding) return;
  const projectedMessage = projectedGroupMessage({ message, binding, employeeId });
  await employeeConversationStore.appendMessage({ conversationId: binding.conversationId, message: projectedMessage });
  realtime.broadcast({
    type: "employee_message_completed",
    employeeId,
    threadId,
    conversationId: binding.conversationId,
    message: projectedMessage,
    source: "group",
    projectId: binding.projectId,
    targetProjectId: binding.targetProjectId,
    executionRoot: binding.executionRoot,
    roomId,
  });
  realtime.broadcast({ type: "sessions_changed", threadId, conversationId: binding.conversationId, employeeId, source: "group", projectId: binding.projectId, targetProjectId: binding.targetProjectId, roomId });
};
const groupRoomEntries = await Promise.all(projectIdentities.filter((identity) => identity.kind !== "employee").map(async (identity) => {
  const roomId = roomIdForProject(identity);
  const stateFile = identity.kind === "personal"
    ? path.join(projectRoot, "runtime", "group-room.json")
    : path.join(projectRoot, "runtime", "group-rooms", `${encodeURIComponent(identity.projectId)}.json`);
  const room = await createGroupRoomStore({
    stateFile,
    project: identity.name,
    projectId: identity.projectId,
    roomId,
    agentDefinitions: employeeRegistry.listRuntimeProfiles().map((employee) => ({
      id: employee.id,
      name: employee.name,
      shortName: employee.shortName,
      aliases: employee.aliases,
      responsibility: employee.responsibility,
      instructions: employee.instructions,
      modelProviderId: employee.modelProviderId,
      model: employee.model,
      reasoningEffort: employee.reasoningEffort,
    })),
    defaultModelSettings: employeeDefaultSettings,
    broadcast: realtime.broadcast,
    onMessageCreated: broadcastEmployeeGroupMessage,
  });
  return { identity, room };
}));
const groupRoom = groupRoomEntries.find(({ identity }) => identity.kind === "personal")?.room
  || groupRoomEntries[0]?.room;
const groupRoomDirectory = createGroupRoomDirectory({ rooms: groupRoomEntries.map(({ room }) => room) });
const employeeConversationStore = await createAgentConversationStore({
  stateFile: path.join(projectRoot, "runtime", "employee-conversations.json"),
  historyRoot: path.join(projectRoot, "runtime", "employee-conversations"),
  groupRoom,
  roomDirectory: groupRoomDirectory,
});
const recordEmployeeGroupContext = async ({ identity, room, agentId, threadId, messages, quotedMessage = null }) => {
  const employee = employeeRegistry.get(agentId);
  const delivered = Array.isArray(messages) ? messages.filter(Boolean) : [];
  if (quotedMessage?.id && !delivered.some((message) => message?.id === quotedMessage.id)) delivered.push(quotedMessage);
  delivered.sort((left, right) => (Number(left?.sequence) || 0) - (Number(right?.sequence) || 0));
  if (!employee || !threadId || !delivered.length) return;
  const employeeProject = projectIdentity.getForEmployee(agentId);
  const binding = await employeeConversationStore.openGroupForAgent({
    agentId,
    roomId: room.snapshot().room.id,
    projectId: employeeProject?.projectId,
    targetProjectId: identity.projectId,
    executionRoot: identity.root || identity.roots?.project,
    threadId,
    title: `${room.snapshot().room.name} · ${employee.name}`,
  });
  if (!binding) return;
  for (const message of delivered) {
    const projected = projectedGroupMessage({ message, binding, employeeId: agentId });
    if (projected.text) {
      await employeeConversationStore.appendMessage({ conversationId: binding.conversationId, message: projected });
    }
  }
  realtime.broadcast({
    type: "sessions_changed",
    threadId,
    conversationId: binding.conversationId,
    employeeId: agentId,
    source: "group",
    projectId: binding.projectId,
    targetProjectId: binding.targetProjectId,
    roomId: binding.roomId,
  });
};
const employeeGrowthStore = await createEmployeeGrowthStore({
  stateFile: path.join(projectRoot, "runtime", "employee-growth.json"),
  registry: employeeRegistry,
});
const employeeGrowth = createEmployeeGrowthService({
  registry: employeeRegistry,
  store: employeeGrowthStore,
  reviewer: createEmployeeGrowthReviewer(),
  conversationStore: employeeConversationStore,
  broadcast: realtime.broadcast,
});
for (const employee of employeeRegistry.list()) await employeeGrowth.syncRules(employee.id);
agentTasks = await createBackgroundTaskService({
  stateFile: path.join(projectRoot, "runtime", "background-tasks.json"), registry: employeeRegistry,
  conversations, modelProviders, bindings: employeeConversationStore, queue: followUpQueue, execution, broadcast: realtime.broadcast,
});
agentTasks = await extendEmployeeTasks(agentTasks, {
      releaseDirectory: path.join(projectRoot, "runtime", "release-requests"),
      stateRoot: path.join(process.env.NEGUS_UI_STATE_ROOT || path.join(projectRoot, 'runtime', 'ui-feishu'), 'employee-tasks'),
      registry: employeeRegistry, modelProviders, appServerClient, bindings: employeeConversationStore,
      providerForThread: threadId => appServerConversations.getRecordedProviderForThread(threadId),
      conversations: appServerConversations,
      registerSession: appServerConversations.registerSession,
      execution, queue: followUpQueue, broadcast: realtime.broadcast,
    });
employeeRuntime = createEmployeeRuntimeService({
  topicRecords,
  readHistory: appServerConversations.findSessionForProvider,
  readSavedHistory: (id, ...args) => localFiles(id).findSession(...args),
  readRuntimeContext: appServerConversations.getRuntimeContextForProvider,
  readRevision: appServerConversations.getSourceRevisionForProvider,
  registerSession: appServerConversations.registerSession,
  taskService: agentTasks,
  execution,
  registry: employeeRegistry,
  conversationStore: employeeConversationStore,
  projectRoot,
  broadcast: realtime.broadcast,
  onTurnCompleted: event => followUpQueue.handleTurnTerminal(event),
  growthService: employeeGrowth,
  attachmentContent,
  client: appServerClient,
  modelProviders,
  registerMedia: media.register,
});
const employeeProjectDirectory = createEmployeeProjectDirectory({
  agentTasks,
  project,
  projectRoot,
  registry: employeeRegistry,
  projectIdentity,
  employeeRuntime,
  conversations,
  execution,
  employeeConversations: employeeConversationStore,
  roomDirectory: groupRoomDirectory,
});
agentConversationStore = employeeConversationStore;
const publicationStore = await createPublicationStore({
  stateFile: path.join(projectRoot, "runtime", "agent-publications.json"),
});
const artifacts = await createArtifactService({
  stateFile: path.join(projectRoot, "runtime", "artifacts.json"),
  allowedRoot: path.join(projectRoot, "runtime", "agent-artifacts"),
  projectId: project,
  media,
  broadcast: realtime.broadcast,
});
const webOutputs = createWebOutputService({
  projectRoot,
  originBaseUrl: `http://127.0.0.1:${port}`,
  artifacts,
  media,
});
const resolveArtifactInputs = (artifactIds) => [...new Set(Array.isArray(artifactIds) ? artifactIds : [])]
  .slice(0, 6)
  .flatMap((artifactId) => {
    try {
      const artifact = artifacts.get(artifactId);
      return media.resolveMany([artifact.sourceMediaId]);
    } catch {
      return [];
    }
  });
const multiAgentDirectory = new Map(groupRoomEntries.map(({ identity, room }) => {
  const roomId = room.snapshot().room.id;
  const service = createMultiAgentService({
    projectRoot: identity.root || identity.roots?.project || projectRoot,
    employeeWorkRoots: Object.fromEntries(employeeRegistry.list().map((employee) => [employee.id, employee.projectRoot])),
    room,
    broadcast: (event) => realtime.broadcast({ ...event, roomId }),
    webOutputs,
    attachmentContent,
    resolveAttachments: media.resolveMany,
    resolveArtifacts: resolveArtifactInputs,
    registerMedia: media.register,
    onContextDelivered: ({ agentId, threadId, messages }) => recordEmployeeGroupContext({
      identity,
      room,
      agentId,
      threadId,
      messages,
    }),
    appServerClient,
    modelProviders,
  });
  return [roomId, service];
}));
const multiAgent = multiAgentDirectory.get(groupRoom.snapshot().room.id);
const agentPublicationService = createAgentPublicationService({
  conversationStore: agentConversationStore,
  conversations,
  groupRoom,
  roomDirectory: groupRoomDirectory,
  publicationStore,
});
const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
const fushengUsage = createFushengUsageService({
  credentialsFile: path.join(os.homedir(), ".negus", "fusheng-credentials.json"),
  legacyCredentialsFile: path.join(localAppData, "FushengUsageMonitor", "credentials.json"),
});
const projectActivityIndex = createProjectActivityIndex({
  projectDirectory: projectIdentity,
  conversations,
  roomDirectory: groupRoomDirectory,
  excludeThread: (threadId) => employeeRuntime.ownsThread(threadId)
    || Boolean(agentConversationStore.findByRuntimeSession("codex", threadId)),
});
const projectStatus = createProjectStatusService({ activityIndex: projectActivityIndex });

const serveStatic = createStaticFileServer(webRoot);
const readWebVersion = createWebVersionReader(webRoot);
const conversationSummary = createConversationSummaryService({ cacheRoot: path.join(projectRoot, "runtime", "conversation-summaries") });
const conversationForward = createConversationForwardService({
  directory: employeeProjectDirectory, conversations, employeeRuntime, summaryService: conversationSummary, media,
  uploadRoot: path.join(projectRoot, "runtime", "uploads"),
  stateRoot: path.join(projectRoot, "runtime", "conversation-forwards"), queue: followUpQueue,
});
void followUpQueue.start();

await extendGroupRooms({ stateRoot: path.resolve(process.env.NEGUS_UI_STATE_ROOT || path.join(projectRoot, 'runtime', 'ui-feishu')), roomDirectory: groupRoomDirectory, services: multiAgentDirectory,
  projects: () => projectIdentity.list(), employees: () => employeeRegistry.listRuntimeProfiles(), broadcast: realtime.broadcast,
  onMessageCreated: broadcastEmployeeGroupMessage,
  defaultModelSettings: employeeDefaultSettings,
  createServiceOptions: (identity, room) => ({ projectRoot: identity.root || projectRoot,
    // Group work is performed on the selected project, so every employee sees
    // the same repository and can review one another's changes.  The private
    // employee roots are for personal conversations and must not become the
    // cwd for a project group.
    employeeWorkRoots: Object.fromEntries(employeeRegistry.list().map(employee => [employee.id, identity.root || projectRoot])),
    broadcast: event => realtime.broadcast({ ...event, roomId: room.snapshot().room.id }), webOutputs, attachmentContent,
    resolveAttachments: media.resolveMany, resolveArtifacts: resolveArtifactInputs,
    onContextDelivered: ({ agentId, threadId, messages }) => recordEmployeeGroupContext({ identity, room, agentId, threadId, messages }),
    appServerClient, modelProviders, bindings: employeeConversationStore, agentTasks, queue: followUpQueue, execution,
    registerSession: appServerConversations.registerSession, providerForThread: threadId => appServerConversations.getRecordedProviderForThread(threadId),
  }),
});
const requestHandler = createRequestHandler({museMessages,
  conversationForward, agentTasks,
  token, project, projectRoot, device, observerPort, conversations, execution, media, realtime, submissions,
  followUpQueue, contextManagement, groupRoom, roomDirectory: groupRoomDirectory, multiAgent, multiAgentDirectory, artifacts, webOutputs, fushengUsage, readWebVersion, serveStatic,
  agentConversationStore, agentPublicationService, employeeRuntime,
  employeeProjectDirectory, employeeGrowth,
  modelProviders, projectActivityIndex, projectStatus,
});
const server = http.createServer(requestHandler);

let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  server.close();
  realtime.close();
  conversations.close();
  for (const [id, history] of histories) if (id !== "current") history.close();
  await Promise.allSettled([...new Set(multiAgentDirectory.values())].map(service => service.close()));
  webOutputs.close();
  employeeRuntime.close();
  modelProviders.close();
  const results = await Promise.allSettled([
    agentTasks.close(), followUpQueue.close(), execution.close(), submissions.close(),
    imageGenerationRuns.close(), contextManagement.close(), artifacts.close(),
    ...groupRoomEntries.map(({ room }) => room.close()),
    employeeGrowthStore.close(), employeeConversationStore.close(), projectIdentity.close(),
    employeeRegistry.close(), publicationStore.close(),
  ]);
  if (results.some((result) => result.status === "rejected")) console.warn("[shutdown] Some stores failed to flush; inspect persistence.");
  server.closeIdleConnections?.();
};
process.once("SIGINT", close);
process.once("SIGTERM", close);

server.listen(port, "0.0.0.0", () => {
  console.log(`[remote-room-demo] ${projectRoot}`);
  console.log(`[remote-room-demo] device: ${deviceName}`);
  console.log(`[remote-room-demo] http://127.0.0.1:${port}/?token=${token}`);
});
