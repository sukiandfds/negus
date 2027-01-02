import { route as deviceRoute } from '../../../scripts/devices/worker.mjs';
import { projectEvents } from '../external-assistant/project-events.mjs';
import { openLegacyTaskLedger } from '../external-assistant/legacy-task-ledger.mjs';
import { externalRoutes } from '../external-assistant/routes.mjs';
import { panelSignals } from '../status-panel/resources.mjs';
import { taskChatUrl } from "../conversations/links.mjs";
import { createTaskRoutes } from "../tasks/task-routes.mjs";
import { secureInputRoute } from '../connections/secret-input.mjs';
import { createCloudflareConnection } from '../connections/cloudflare.mjs';
import { createConnectionRoutes } from '../connections/routes.mjs';
import { createImageSettingsRoutes } from "../image-generation/routes.mjs";
import { createLynnWorkbenchRoutes } from "../image-generation/lynn-workbench-routes.mjs";
import { createImageSettingsStore } from "../image-generation/image-settings.mjs";
import { createImageService } from "../image-generation/image-service.mjs";
import { createConversationForwardRoutes } from "../conversation-forward/routes.mjs";
import { createMaintenanceGate, serviceBlockers } from "./maintenance-gate.mjs";
import { sendJson } from "./request-utils.mjs";
import { latencyRoutes } from '../ops-latency/routes.mjs';
import { featureUsage } from './feature-usage.mjs';
import { createArtifactRoutes } from "../artifacts/routes.mjs";
import { createConversationRoutes } from "../conversations/routes/conversation-routes.mjs";
import { createFollowUpQueueRoutes } from "../follow-up-queue/routes.mjs";
import { createGroupRoutes } from "../group-chat/routes.mjs";
import { createProgressRoutes } from "../project-progress/routes.mjs";
import { createManagementRoutes } from "../project-management/routes.mjs";
import { createMediaRoutes } from "../media/routes.mjs";
import { createSystemRoutes } from "./system-routes.mjs";
import { createModelChannelRoutes } from "../models/model-channels.mjs";
import { createUsageRoutes } from "../usage-monitor/routes.mjs";
import { createVersionRoutes } from "../app-update/routes.mjs";
import { createAgentPublicationRoutes } from "../agent-sharing/routes.mjs";
import { createEmployeeRoutes } from "../employees/employee-routes.mjs";
import { createEmployeeProjectDirectoryRoutes } from "../project-directory/routes.mjs";
import { createEmployeeGrowthRoutes } from "../employee-growth/routes.mjs";
import { createProjectReviewRoutes } from "../project-status/routes.mjs";
import { createDesktopAutomationReader } from "../desktop/desktop-automations.mjs";
import { createWorkspaceRoutes } from '../desktop/workspace.mjs';
import { createModelDefaultsStore } from '../models/model-defaults-store.mjs';
import path from 'node:path';

export function publicLoadedThreads(ids, employeeRuntime, publicThreadIdForNative) {
  return [...new Set(ids.map(id => {
    const employeeThread = employeeRuntime?.publicThreadIdForNative
      ? employeeRuntime.publicThreadIdForNative(id) : id;
    return employeeThread === id ? publicThreadIdForNative(id) : employeeThread;
  }).filter(Boolean))];
}

export const createRequestHandler = ({
  topicRecords, chatPluginAttachments, museMessages, token, project, projectRoot, device, observerPort, webPort, conversations, execution, media, realtime, submissions,
  conversationForward, followUpQueue, contextManagement, groupRoom, roomDirectory, multiAgentDirectory, artifacts, webOutputs, fushengUsage, readWebVersion, serveStatic,
  agentConversationStore, agentPublicationService, publicThreadIdForNative = id => id,
  employeeRuntime, employeeRegistry, employeeProjectDirectory, employeeGrowth, modelProviders, projectActivityIndex, projectStatus, agentTasks,
  ownerOptions, latency, latencyRegistry, readAutomations = createDesktopAutomationReader({ projectRoot }),
  usage = featureUsage(projectRoot),
  imageSettings: suppliedImageSettings, imageService: suppliedImageService,
  lynnWorkbench: suppliedLynnWorkbench, lynnProjectId, lynnRoot, lynnDataDir,
}) => {
  const connectPanel=panelSignals({readAutomations,agentTasks});
  const externalEvents = modelProviders?.modelEvents?.events || projectEvents(projectRoot, usage);
  const modelDefaults = createModelDefaultsStore(path.join(projectRoot, 'runtime/model-defaults.json'));
  const legacyTaskLedger = employeeProjectDirectory && openLegacyTaskLedger({projectRoot});
  const maintenance = createMaintenanceGate({
    projectRoot, execution, followUpQueue,
    tasks: agentTasks,
    busyReasons: auto => serviceBlockers({ execution, followUpQueue, employeeRuntime, conversationForward, agentTasks,
      ...Object.fromEntries([...multiAgentDirectory.values()].map((service, i) => [`group:${i}`, service])) }, auto),
  });
  const conversationRoutes = createConversationRoutes({ projectRoot, artifacts, topicRecords, employeeProjectDirectory, latency, museMessages, readAutomations,
      conversations, execution, followUpQueue, contextManagement, media, submissionStore: submissions,
      broadcast: realtime.broadcast,
      publishThreadEvent: execution.publishThreadEvent,
      agentConversationStore,
      employeeRuntime,
      agentTasks,
      roomDirectory,
      modelProviders,
    });
  const directoryRoutes = createEmployeeProjectDirectoryRoutes({ directory: employeeProjectDirectory, projectRoot });
  const imageSettings = suppliedImageSettings || createImageSettingsStore(path.join(projectRoot, "runtime/image-settings.json"));
  const imageService = suppliedImageService || createImageService({
    store: imageSettings,
    stateFile: path.join(projectRoot, "runtime/image-runs.json"),
  });
  const imageRoutes = createImageSettingsRoutes({ projectRoot, store: imageSettings, imageService });
  const lynnWorkbench = suppliedLynnWorkbench || createLynnWorkbenchRoutes({
    imageService,
    projectId: lynnProjectId || project || "negus",
    root: lynnRoot,
    dataDir: lynnDataDir,
  });
  const lynnRoutes = lynnWorkbench.route;
  const workspaceRoutes = createWorkspaceRoutes(projectRoot);
  const channelRoutes = createModelChannelRoutes({ modelProviders, modelDefaults, projectRoot, fushengUsage });
  const queueRoutes = createFollowUpQueueRoutes({ queue: followUpQueue, media, museMessages });
  const agentRoutes = createAgentPublicationRoutes({
    conversationStore: agentConversationStore, publicationService: agentPublicationService, employeeRuntime,
  });
  const connection = createCloudflareConnection();
  const readLoadedThreads = async () => publicLoadedThreads(
    await modelProviders.listLoadedThreadIds(), employeeRuntime, publicThreadIdForNative);
  const external = externalRoutes({
    messageLinkOrigins: webPort ? [`http://localhost:${webPort}`, `http://127.0.0.1:${webPort}`] : [],
    agentRoutes, latency, latencyRegistry, connection, readLoadedThreads, ownerOptions,
    queueRoutes,
    channelRoutes, workspaceRoutes, usage, broadcast: realtime.broadcast,
    lynnRoutes, lynnTasks: lynnWorkbench.tasks, webOutputs,
    conversationRoutes, directoryRoutes, imageRoutes, imageService, imageSettings, chatPluginAttachments,
    device, topicRecords, conversationForward, projectStatus, projectActivityIndex,
    employeeGrowth, employeeRegistry, agentPublicationService, contextManagement, projectRoot, execution, employeeRuntime, museMessages, followUpQueue, legacyTaskLedger, events:externalEvents, workspaceToken:token, directory:employeeProjectDirectory, roomDirectory, agentConversationStore, multiAgentDirectory, tasks:agentTasks, artifacts, schedules:readAutomations, conversations, media, fushengUsage, readWebVersion, modelProviders, modelDefaults});
  const routes = [
    usage.clientAction,
    ...(latency ? [latencyRoutes(latency, latencyRegistry)] : []),
    workspaceRoutes,
    external.admin,
    createTaskRoutes({ roomDirectory, multiAgentDirectory, agentTasks, employeeProjectDirectory }),
    createGroupRoutes({ groupRoom, roomDirectory, media, multiAgentDirectory }),
    secureInputRoute,
    createConnectionRoutes({ connection }),
    lynnRoutes,
    imageRoutes,
    async (request, response, url) => {
      if (url.pathname !== '/api/desktop/automations' || request.method !== 'GET') return false;
      sendJson(response, await readAutomations());
      return true;
    },
    ...(conversationForward ? [createConversationForwardRoutes({ service: conversationForward })] : []),
    createVersionRoutes({ readWebVersion }),
    async (request, response, url) => {
      if (url.pathname !== "/api/thread-residency" || request.method !== "GET" || !modelProviders?.listLoadedThreadIds) return false;
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, { threadIds: await readLoadedThreads() });
      return true;
    },
    createArtifactRoutes({ groupRoom, roomDirectory, artifacts, webOutputs }),
    agentRoutes,
    ...(employeeRuntime ? [createEmployeeRoutes({ employeeRuntime })] : []),
    ...(employeeProjectDirectory ? [directoryRoutes] : []),
    ...(employeeGrowth ? [createEmployeeGrowthRoutes({ growth: employeeGrowth, usage })] : []),
    ...(projectActivityIndex ? [createProjectReviewRoutes({ activityIndex: projectActivityIndex, projectStatus, events:externalEvents })] : []),
    queueRoutes,
    conversationRoutes,
    createUsageRoutes({ fushengUsage }),
    createProgressRoutes({ project, projectRoot, directory:employeeProjectDirectory }),
    createManagementRoutes({ project, projectRoot, directory:employeeProjectDirectory }),
    createMediaRoutes(media),
    createSystemRoutes({ token, project, projectRoot, device, observerPort, realtime:{...realtime,connect(req,res){realtime.connect(req,res);connectPanel(req,res);}}, channelRoutes }),
  ];

  const handle = async (request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "127.0.0.1"}`);
    const routed = request.headers['x-negus-device'];
    if (routed && routed !== device?.id) {
      sendJson(response, {error:'设备与隧道配置不符'}, 503);
      return;
    }
    // Before the edge route is enabled the existing tunnel reaches this server directly.
    const localPortal = url.origin === process.env.NEGUS_DEVICE_ORIGIN;
    if (!routed && device?.id && (localPortal || url.hostname === device.hostname)) {
      if (!localPortal) url.protocol = 'https:';
      const target = await deviceRoute(url, {}, device.id);
      if (target instanceof Response) {
        response.writeHead(target.status, Object.fromEntries(target.headers));
        response.end(await target.text());
        return;
      }
      if (target.device.id !== device.id) {
        response.writeHead(503, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
        response.end('<meta charset="utf-8"><p>设备离线</p><a href="/">返回设备列表</a>');
        return;
      }
      url.pathname = target.path;
      request.url = url.pathname + url.search;
      if (target.scoped) request.deviceBase = '/' + device.id;
    }
    if(url.pathname === '/mcp/muse') {
      if (maintenance(request,response,url)) return;
      try { await external.mcp(request,response,url); }
      catch(error) { if(!response.headersSent) sendJson(response,{error:error.statusCode===403?'接入已失效或请求不可用':'请求无法处理'},error.statusCode||503); else response.end(); }
      finally { maintenance.release(request); }
      return;
    }
    if (url.pathname === '/' && url.searchParams.get('view') === 'tasks' && url.searchParams.has('task')) {
      const task = agentTasks?.taskById(url.searchParams.get('task'));
      if (task?.kind === 'assistant' && task.runtime.threadId) {
        response.writeHead(302, {Location: (request.deviceBase || '') + taskChatUrl(task).replace(/^\/[^/]+\//, '/'), 'Cache-Control':'no-store'});
        response.end();
        return;
      }
    }
    const apiRoute = url.pathname.startsWith("/api/") || url.pathname === "/events";

    if (maintenance(request, response, url)) return;
    const complete = apiRoute && usage.observe(request, response, url);
    try {
      for (const route of routes) {
        if (await route(request, response, url)) return;
      }
      if (apiRoute) {
        sendJson(response, { error: "Not found" }, 404);
        return;
      }
      await serveStatic(url, response, request.deviceBase);
    } catch (error) {
      sendJson(response, { error: error instanceof Error ? error.message : String(error) }, error?.statusCode || 503);
    } finally {
      if (complete) complete();
      maintenance.release(request);
    }
  };
  handle.localServer = () => external.localServer(maintenance.runLocal);
  handle.runtimeMcp = (authorize, operations, secret) => external.runtimeServer(authorize, operations, secret, maintenance.runLocal);
  handle.close = () => {
    legacyTaskLedger?.close();
    usage.close();
  };
  return handle;
};
