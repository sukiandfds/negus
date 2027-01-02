import { devices, hostname, legacy } from "../../scripts/devices/directory.mjs";
import { configureDeviceLinks } from "./conversations/links.mjs";
import { readJson, serviceEndpoint, serviceStateFile, writeJson, config } from "../../scripts/negus-service-common.mjs";
import { createEmployeeWorkspace } from "./employees/workspace.mjs";
import { executionPolicy, turnExecutionPolicy } from "./execution/execution-policy.mjs";
import { inferFocus, inferGroupFocus } from './status-panel/focus-model.mjs';
import { topicWriter } from './status-panel/topics.mjs';
import { queueConversations } from './follow-up-queue/queue-conversations.mjs';
import {externalMessages} from './external-assistant/messages.mjs';
import { conversationPrompt } from "./conversations/conversation-prompt.mjs";
import { loadCosAttachments } from "./media/cos-attachments.mjs";
import { registerGroupRooms } from "./group-chat/rooms.mjs";
import { extendEmployeeTasks } from "./tasks/employee-task-extension.mjs";
import { existingProjects, withExistingConversations } from "./project-directory/existing-projects.mjs";
import { createBackgroundTaskService } from "./tasks/background-service.mjs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { createJsonlConversationStore } from "./conversations/jsonl-conversation-store.mjs";
import { readLocalThreadIndex } from "./conversations/local-thread-index.mjs";
import { createAppServerConversationStore } from "./conversations/app-server-conversation-store.mjs";
import { createAppServerClient } from "./execution/app-server-client.mjs";
import { createProviderConversationStore } from "./conversations/provider-conversation-store.mjs";
import { createConversationService } from "./conversations/conversation-service.mjs";
import { createConversationVersionStore } from "./conversations/conversation-version-store.mjs";
import { createMediaService } from "./media/media-service.mjs";
import { createRealtimeHub } from "./http/realtime-hub.mjs";
import { createExecutionTracker } from "./execution/execution-tracker.mjs";
import { createSubmissionStore } from "./conversations/submission-store.mjs";
import { createConversationSummaryService } from "./conversations/conversation-summary-service.mjs";
import { createConversationForwardService } from "./conversation-forward/conversation-forward-service.mjs";
import { createFollowUpQueueService } from "./follow-up-queue/follow-up-queue-service.mjs";
import { createContextManagementService } from "./context-management/context-management-service.mjs";
import { createRequestHandler } from "./http/request-handler.mjs";
import { createLatencyService } from "./ops-latency/service.mjs";
import { correlateLatency } from "./ops-latency/correlation.mjs";
import { latencyRuntimeEvents } from "./ops-latency/runtime-events.mjs";
import { featureUsage } from "./http/feature-usage.mjs";
import { listenRuntimeMcp } from './external-assistant/runtime-mcp.mjs';
import { listenLocalMcp } from './external-assistant/local.mjs';
import { createChatPluginAttachments } from './chat-plugin-attachments.mjs';
import { createStaticFileServer } from "./http/static-files.mjs";
import { createWebVersionReader } from "./app-update/web-version.mjs";
import { createArtifactService } from "./artifacts/artifact-service.mjs";
import { createWebOutputService } from "./artifacts/web-output-service.mjs";
import { createFushengUsageService } from "./usage-monitor/fusheng-usage-service.mjs";
import { createImageGenerationRunStore } from "./image-generation/image-generation-run-store.mjs";
import { resolveLynnProjectId } from "./image-generation/lynn-workbench-routes.mjs";
import { createPublicationStore } from "./agent-sharing/publication-store.mjs";
import { createAgentPublicationService } from "./agent-sharing/agent-publication-service.mjs";
import { createEmployeeRuntimeService } from "./employees/employee-runtime-service.mjs";
import { createEmployeeProjectDirectory } from "./project-directory/employee-project-directory.mjs";
import { createAttachmentContentService } from "./media/attachment-content-service.mjs";
import { loadEmployeeDefinitions } from "./employees/employee-definitions.mjs";
import { createBusinessProjectLoader } from "./project-directory/business-project-config.mjs";
import { createModelProviderService } from "./models/model-provider-service.mjs";
import { syncModelCatalog } from './models/sync-model-catalog.mjs';
import { finalModelError, modelFailure } from './models/model-execution-records.mjs';
import { createProjectActivityIndex } from "./project-status/project-activity-index.mjs";
import { createProjectStatusService } from "./project-status/project-status-service.mjs";

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};

const port = Number(getArg("--port") ?? (await serviceEndpoint()).port);
const observerPort = Number(getArg("--observer-port", "9350"));
const project = getArg("--project", "negus");
const projectRoot = path.resolve(getArg("--project-root", process.cwd()));
const ingress = await readJson(path.join(projectRoot, 'runtime/negus-tunnel.json'));
const deviceId = ingress?.deviceId || (ingress?.hostname === hostname ? legacy.id : undefined);
if (deviceId) configureDeviceLinks(deviceId, deviceId === legacy.id);
const employeesRoot = path.join(projectRoot, "employees");
const webRoot = path.resolve(getArg("--web-root", path.join(process.cwd(), "ui-feishu", "dist")));
const managedDevice = args.includes('--managed-device');
const token = managedDevice ? (await config()).token : getArg("--token", randomBytes(12).toString("hex"));
const deviceName = String(getArg("--device-name", devices.get(deviceId)?.name || os.hostname())).trim() || os.hostname();
const device = { id: deviceId, hostname: ingress?.hostname, name: deviceName, startedAt: new Date().toISOString() };
const sessionRoot = process.env.CODEX_SESSION_DIR || path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "sessions");
const fallbackSessionRoots = [path.join(os.homedir(), '.codex', 'sessions')];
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
const latency = correlateLatency(createLatencyService({ root:projectRoot,
  onIncidentChange: () => realtime.broadcast({ type:'feature_changed', feature:'assistant_latency_list' }),
}));
const realtime = createRealtimeHub({ latency });
const submissions = createSubmissionStore({
  onInterruptedSteer: (entry, turnId) => execution.rememberInterruptedInput(entry, turnId),
  stateFile: path.join(projectRoot, "runtime", "session-submissions.json"),
});
let followUpQueue;
let agentTasks;
const usage = featureUsage(projectRoot);
const chatPluginAttachments = createChatPluginAttachments(media);
function onTurnTerminal(event) {
  usage.finishTurn(event);
  return followUpQueue?.handleTurnTerminal(event);
}
const identifyLatencyThread = thread => {
  const binding = employeeConversationStore.findByRuntimeSession('codex', thread);
  const employee = binding?.agentId || employeeRegistry.list().find(e => e.mainThreadId === thread)?.id
    || agentTasks?.tasksForThread?.(thread)?.[0]?.agentId;
  return { employee, conversation:binding?.conversationId };
};
const execution = createExecutionTracker({
  onUserStop: (threadId, turnId) => contextManagement?.cancelRead(threadId, turnId),
  observeLatency: latencyRuntimeEvents(latency, identifyLatencyThread),
  broadcast: event => {
    if (event.type === "user_message_submitted" && !event.queueSubmissionId) contextManagement?.clearNotice(event.threadId);
    realtime.broadcast(event);
  },
  stateFile: path.join(projectRoot, "runtime", "execution-runs.json"),
  onTurnTerminal,
  registerMedia: media.register,
});
let contextManagement;
let employeeRuntime;
function onHistoryError(thread, error) {
  const trace = latency.begin({ thread, submission:randomBytes(12).toString('hex'),
    ...identifyLatencyThread(thread), origin:'diagnostic' });
  latency.stage(trace,'history_error',{ status:error instanceof SyntaxError ? 'invalid_history' : error.code || 'read_failed' });
}
const jsonlConversations = createJsonlConversationStore({
  sessionRoot,
  fallbackSessionRoots,
  projectRoot,
  projectRoots,
  registerMedia: media.reference,
  onChange: realtime.broadcast, onHistoryError,
});
const appServerClient = createAppServerClient({ label: "current" });
const modelProviders = createModelProviderService({
  usage,
  projectRoot,
  syncModelCatalog,
  defaultClient: appServerClient,
});
const employeeDefinitions = await loadEmployeeDefinitions(employeesRoot);
const {
  employeeRegistry, employeeDefaultSettings, projectIdentity, groupHistory, groupRoom, groupRoomDirectory,
  employeeConversationStore, employeeGrowthStore, employeeGrowth,
} = await createEmployeeWorkspace({
  project, projectRoot, employeeDefinitions, refreshBusinessProjects, broadcast: realtime.broadcast,
});
const onTopicChanged = (threadId, version) => realtime.broadcast({ type: 'topic_updated', threadId, version });
const topicRecords = topicWriter(projectRoot, onTopicChanged, {
  usage, infer: input => inferFocus(modelProviders, input),
  eligible: id => !agentTasks?.ownsThread?.(id) && !groupRoomDirectory.threadIds().includes(id),
});
const conversationStoreOptions = {
  topicRecords, latency,
  onTopicChanged,
  publicThreadIdForNative: id => employeeRuntime?.ownsThread?.(id) ? null : appServerConversations.publicThreadIdForNative(id),
  ordinaryRole: employeeDefinitions.find(employee => employee.id === "negus-assistant")?.instructions,
  historyFallback: (...args) => jsonlConversations.findSession(...args),
  nativeSubagents: archived => jsonlConversations.listNativeSubagents(archived),
  projectRoot,
  projectRoots,
  autoTitleStateFile: path.join(projectRoot, "runtime", "conversation-display-titles.json"),
  onSessionListChanged: (threadId) => realtime.broadcast({ type: "sessions_changed", threadId }),
  registerMedia: media.reference,
  onProtocolMessage: (message) => {
    if (employeeRuntime) {
      const original = message;
      message = employeeRuntime.publicProtocolMessage(message);
      if (!message) return;
      if (message !== original) return;
    }
    message = appServerConversations.publicProtocolMessage(message);
    if (!message) return;
    void appServerConversations.handleProtocolMessage(message, execution).catch((error) => {
      console.error("[model-settings] Could not save successful selection:", error.message);
    });
    const turn = message?.method === 'turn/completed' && message.params?.turn;
    const employeeThread = employeeRuntime?.ownsThread(message?.params?.threadId);
    if (!employeeThread) execution.handleProtocolMessage(turn?.status === 'failed'
      ? { ...message, params: { ...message.params, turn: { ...turn, error: { message: modelFailure(turn.error).reason } } } }
      : finalModelError(message?.method, message?.params)
        ? { ...message, params: { ...message.params, error: { message: modelFailure(message.params.error).reason } } }
        : message);
    void agentTasks?.onProtocolMessage(message).catch(error => console.error("[agent-tasks]", error.message));
    if (!employeeThread) contextManagement?.handleProtocolMessage(message);
    void employeeConversationStore.recordRuntimeEvent(message);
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
    const developerInstructions = conversationPrompt(employee.instructions);
    return {
      resume: { ...executionPolicy, developerInstructions },
      turn: { ...turnExecutionPolicy, cwd: employee.projectRoot, developerInstructions },
    };
  },
  client: appServerClient,
};
const currentConversations = createAppServerConversationStore(conversationStoreOptions);
const histories = new Map([['current', jsonlConversations]]);
const { homeFor } = modelProviders;
const localFiles = id => {
  if (!histories.has(id)) histories.set(id, createJsonlConversationStore({
    sessionRoot: path.join(homeFor(id), 'sessions'), projectRoot, projectRoots,
    registerMedia: media.reference, onChange: realtime.broadcast, onHistoryError,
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
    goalAttachmentRoot: path.join(homeFor(providerId), "attachments"),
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
const directoryConversations = await withExistingConversations(conversations, conversationStoreOptions);
const deletion = await appServerConversations.enableDeletion(projectRoot, { sessionRoots: [sessionRoot, ...fallbackSessionRoots] });
conversations = {
  ...directoryConversations, ...deletion,
  listSessions: async (...args) => (await directoryConversations.listSessions(...args)).filter(row=>!deletion.isDeleted(row.threadId)),
  findSession: (id,...args) => deletion.isDeleted(id) ? Promise.resolve(null) : directoryConversations.findSession(id,...args),
  sendMessage: async (id,...args) => {
    if (deletion.isDeleted(id)) throw Object.assign(Error('对话已删除'),{statusCode:404});
    return directoryConversations.sendMessage(id,...args);
  },
};
const museMessages = externalMessages(projectRoot, {
  usage, submissions, modelProviders, directory: () => employeeProjectDirectory,
});
followUpQueue = createFollowUpQueueService({
  museMessages, latency, identifyLatencyThread, topicRecords,
  submissionStore: submissions, modelProviders,
  stateFile: path.join(projectRoot, "runtime", "follow-up-queues.json"),
  compactionTraceFor: threadId => contextManagement?.traceFor(threadId),
  isCompacting: threadId => contextManagement?.getStatus(threadId).phase === "compacting",
  execution,
  conversations: queueConversations(conversations, employeeRegistry, () => employeeRuntime),
  media,
  publishThreadEvent: execution.publishThreadEvent,
  sourceActorFor: (threadId, submissionId) => museMessages.actorFor(threadId,submissionId) || agentTasks?.sourceActorFor?.(threadId, submissionId),
});

contextManagement = await createContextManagementService({
  latency,
  onError: (threadId, _error, { current, compactionRevision }) => {
    if (!current) console.warn("[context-management] stale compaction request failed", { threadId, compactionRevision });
  },
  stateFile: path.join(projectRoot, "runtime", "context-settings.json"),
  onCompacted: (threadId, status, operation) => {
    execution.restoreAfterCompaction(threadId, operation);
    operation?.trace?.mark('queue_release');
    followUpQueue.handleTurnTerminal({ threadId, status, compacted: true });
  },
  broadcast: realtime.broadcast,
  getExecutionStatus: execution.getStatus,
  knownFinishedTurn: execution.knownFinishedTurn,
  getRuntimeContext: (threadId) => employeeRuntime?.ownsThread?.(threadId)
    ? employeeRuntime.getRuntimeContext(threadId)
    : conversations.getRuntimeContext(threadId),
  compactContext: async threadId => {
    await followUpQueue.beforeCompaction(threadId);
    return employeeRuntime?.ownsThread?.(threadId)
      ? employeeRuntime.compactContext(threadId)
      : conversations.compactContext(threadId);
  },
});
const runtimeMcpReady = Promise.withResolvers();
const runtimeMcp = await listenRuntimeMcp(async (...args) => (await runtimeMcpReady.promise)(...args));
agentTasks = await createBackgroundTaskService({
  stateFile: path.join(projectRoot, "runtime", "background-tasks.json"), registry: employeeRegistry,
  conversations, modelProviders, bindings: employeeConversationStore, queue: followUpQueue, execution, runtimeMcp, projectIdentity, broadcast: realtime.broadcast,
});
agentTasks = await extendEmployeeTasks(agentTasks, {
      runtimeMcp, latency,
      projectRoot, projectIdentity, museMessages,
      releaseDirectory: path.join(projectRoot, "runtime", "release-requests"),
      stateRoot: path.join(process.env.NEGUS_UI_STATE_ROOT || path.join(projectRoot, 'runtime', 'ui-feishu'), 'employee-tasks'),
      registry: employeeRegistry, modelProviders, appServerClient, bindings: employeeConversationStore,
      providerForThread: threadId => appServerConversations.getRecordedProviderForThread(threadId),
      // Task startup must see the same legacy history as the directory before pruning missing tasks.
      conversations: { ...appServerConversations, listSessions: conversations.listSessions },
      registerSession: appServerConversations.registerSession,
      execution, queue: followUpQueue, broadcast: realtime.broadcast,
    });
employeeRuntime = createEmployeeRuntimeService({
  topicRecords, latency,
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
  onTurnCompleted: onTurnTerminal,
  onContextProtocolMessage: message => contextManagement.handleProtocolMessage(message),
  growthService: employeeGrowth,
  client: appServerClient,
  modelProviders,
  registerMedia: media.reference,
});
const employeeProjectDirectory = createEmployeeProjectDirectory({
  museMessages,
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
const lynnProjectId = await resolveLynnProjectId({
  directory: employeeProjectDirectory,
  projectRoot,
  fallback: project,
});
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
const multiAgentDirectory = new Map();
const agentPublicationService = createAgentPublicationService({
  conversationStore: employeeConversationStore,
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
  readEmployeeSessions: async identity => (await employeeProjectDirectory.list()).projects
    .find(row=>row.projectId===identity.projectId)?.conversations.filter(row=>row.main || row.role==='task') || [],
  readEmployeeSession: (identity,row) => row.main
    ? employeeRuntime.readSession(identity.employeeId,{readOnly:true})
    : conversations.findSession(row.threadId,"all",{readOnly:true}),
  excludeThread: (threadId) => employeeRuntime.ownsThread(threadId)
    || Boolean(employeeConversationStore.findByRuntimeSession("codex", threadId)),
});
const projectStatus = createProjectStatusService({ activityIndex: projectActivityIndex, modelProviders });

const serveStatic = createStaticFileServer(webRoot);
const readWebVersion = createWebVersionReader(webRoot);
const conversationSummary = createConversationSummaryService({ cacheRoot: path.join(projectRoot, "runtime", "conversation-summaries") });
const conversationForward = createConversationForwardService({
  directory: employeeProjectDirectory, conversations, employeeRuntime, museMessages, summaryService: conversationSummary, media,
  uploadRoot: path.join(projectRoot, "runtime", "uploads"),
  stateRoot: path.join(projectRoot, "runtime", "conversation-forwards"), queue: followUpQueue,
});
museMessages.recover();
void followUpQueue.start();

await registerGroupRooms({ stateRoot: path.resolve(process.env.NEGUS_UI_STATE_ROOT || path.join(projectRoot, 'runtime', 'ui-feishu')), roomDirectory: groupRoomDirectory, services: multiAgentDirectory,
  projects: () => projectIdentity.list(), employees: () => employeeRegistry.listRuntimeProfiles(), broadcast: realtime.broadcast,
  onMessageCreated: groupHistory.onMessageCreated,
  defaultModelSettings: employeeDefaultSettings,
  createServiceOptions: (identity, room) => ({ runtimeMcp, latency, installationRoot: projectRoot, projectRoot: identity.root || projectRoot,
    projectFor: id => projectIdentity.get(id)?.root,
    // Group work is performed on the selected project, so every employee sees
    // the same repository and can review one another's changes.  The private
    // employee roots are for personal conversations and must not become the
    // cwd for a project group.
    employeeWorkRoots: Object.fromEntries(employeeRegistry.list().map(employee => [employee.id, identity.root || projectRoot])),
    broadcast: event => realtime.broadcast({ ...event, roomId: room.info().id }),
    media, resolveAttachments: media.resolveMany, resolveArtifacts: resolveArtifactInputs,
    onContextDelivered: ({ agentId, threadId, messages }) => groupHistory.record({ identity, room, agentId, threadId, messages }),
    inferFocus: input => inferFocus(modelProviders, input),
    inferGroupFocus: input => inferGroupFocus(modelProviders, input),
    appServerClient, modelProviders, bindings: employeeConversationStore, agentTasks, queue: followUpQueue, execution,
    registerSession: appServerConversations.registerSession, providerForThread: threadId => appServerConversations.getRecordedProviderForThread(threadId),
  }),
});
const requestHandler = createRequestHandler({webPort:port, usage, latency, latencyRegistry:employeeRegistry, museMessages, topicRecords, chatPluginAttachments,
  conversationForward, agentTasks,
  token, project, projectRoot, device, observerPort, conversations, execution, media, realtime, submissions,
  followUpQueue, contextManagement, groupRoom, roomDirectory: groupRoomDirectory, multiAgentDirectory, artifacts, webOutputs, fushengUsage, readWebVersion, serveStatic,
  agentConversationStore: employeeConversationStore, agentPublicationService, employeeRuntime, employeeRegistry,
  employeeProjectDirectory, employeeGrowth,
  publicThreadIdForNative: appServerConversations.publicThreadIdForNative,
  modelProviders, projectActivityIndex, projectStatus, lynnProjectId,
});
runtimeMcpReady.resolve(requestHandler.runtimeMcp);
const server = http.createServer(requestHandler);
const closeLocalMcp = await listenLocalMcp(projectRoot, requestHandler.localServer)
  .catch(error => console.warn('[local MCP]', error.code || error.message));

let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  server.close();
  closeLocalMcp?.();
  await runtimeMcp.close();
  chatPluginAttachments.close();
  projectStatus.close();
  museMessages.close();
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
    groupRoomDirectory.close(),
    employeeGrowthStore.close(), employeeConversationStore.close(), projectIdentity.close(),
    employeeRegistry.close(), publicationStore.close(),
  ]);
  if (results.some((result) => result.status === "rejected")) console.warn("[shutdown] Some stores failed to flush; inspect persistence.");
  server.closeIdleConnections?.();
  await latency.close();
  requestHandler.close();
};
process.once("SIGINT", close);
process.once("SIGTERM", close);

server.listen(port, process.env.NEGUS_BIND_HOST || "0.0.0.0", () => {
  console.log(`[negus] ${projectRoot}`);
  console.log(`[negus] device: ${deviceName}`);
  if (managedDevice) {
    void writeJson(serviceStateFile, {
      pid: process.pid, entryScript: process.argv[1], startedAt: device.startedAt,
      port, observerPort, webRoot, deviceName, project,
    }).catch(error => console.error('[negus] service state', error.message));
  }
  console.log(`[negus] http://127.0.0.1:${port}/`);
});
