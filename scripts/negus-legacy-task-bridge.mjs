// Loaded only for a verified pre-pause fallback with a held employee ledger.
// Keep the old employee service, routes, admission checks and result delivery.
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { createTaskKernel as openKernel, terminalStates } from '../ui-feishu/kernel/task-kernel.mjs';
import { createNativeTaskRuntime as nativeRuntime } from '../ui-feishu/kernel/native-task-runtime.mjs';
import { readJson, sendJson } from '../windows/server/http/request-utils.mjs';

export { terminalStates };
let kernel, legacyGate, legacyMessages, expected;
export async function createTaskKernel(options) {
  kernel = await openKernel({ ...options, expectedRelease: expected });
  return kernel;
}

export function createNativeTaskRuntime(options) {
  return nativeRuntime({ ...options, resolve(task, controls, flags) {
    const route = task.resume ? { modelProviderId: task.runtime.modelProviderId, model: task.runtime.model,
      reasoningEffort: task.runtime.reasoningEffort } : {};
    return options.resolve({ ...task, ...route }, controls, flags);
  } });
}

// The old session interrupt checks native activity only. A paused turn is already
// inactive, so honor a stop against its ledger entry after the original binding check.
export function createConversationMessageRoutes(context) {
  const original = legacyMessages(context);
  return async (req, res, url) => {
    if (!kernel?.releaseHold() || req.method !== 'POST' || url.pathname !== '/api/session/interrupt')
      return original(req,res,url);
    const {threadId, conversationId} = await readJson(req);
    await context.authorizeAgentThread({threadId,conversationId});
    const task = context.agentTasks.tasks().find(t => t.state === 'paused' &&
      t.resume?.job === expected && t.runtime.threadId === threadId);
    if (!task) throw Object.assign(Error('当前没有可停止的暂停任务'), {statusCode:409});
    await context.agentTasks.cancelTask(task.id,{suppressContinuation:true});
    await context.agentTasks.cancelRelatedTasks(threadId,task.runtime.turnId);
    sendJson(res,{threadId,turnId:task.runtime.turnId,status:'interrupting'},202);
    return true;
  };
}

export function createMaintenanceGate(options) {
  const stops = new Map();
  const gate = legacyGate(options);
  const handle = (req, res, url) => {
    const job = url.searchParams.get('release');
    if (url.pathname === '/api/maintenance' && job && req.method === 'DELETE') {
      // Ask the actual old gate to authenticate and inspect its lease without deleting a different lease.
      let status, body;
      const receipt = {
        writeHead(code) { status = code; }, end(data) { body = JSON.parse(data); },
      };
      gate({ method: 'GET', socket: req.socket, headers: req.headers }, receipt, url);
      if (status !== 200) { sendJson(res, body, status); return true; }
      if (body.draining || job !== expected || !kernel) {
        sendJson(res, { error: '回退作业或维护锁不匹配' }, 409);
        return true;
      }
      gate(req, receipt, url);
      if (status !== 200 || body.draining) { sendJson(res, body, status); return true; }
      void Promise.all([...stops.values()].map(entry => entry.done)).then(() => kernel.resumeRelease(job)).then(() => sendJson(res, { ...body, release: job }),
        error => sendJson(res, { error: error.message }, 409));
      return true;
    }
    if (gate(req,res,url)) return true;
    if (kernel?.releaseHold() && (url.pathname.startsWith('/api/') || url.pathname === '/mcp/muse')) {
      const probe = req.method === 'GET' && ['/api/project','/api/version'].includes(url.pathname);
      const stop = req.method === 'POST' && (url.pathname === '/api/session/interrupt' || url.pathname === '/api/tasks/action'
        || (url.pathname === '/api/session/status-panel' && url.searchParams.has('stop')));
      if (stop) {
        let finish;
        const done = new Promise(resolve => { finish = resolve; });
        stops.set(req,{done,finish});
      }
      if (!probe && !stop) {
        gate.release(req);
        sendJson(res,{error:'正在核对回退版本，请稍后重试。'},503);
        return true;
      }
    }
    return false;
  };
  handle.release = req => {
    gate.release(req);
    stops.get(req)?.finish();
    stops.delete(req);
  };
  return handle;
}

export async function installLegacyBridge(directory, job) {
  const moduleUrl = name => pathToFileURL(path.join(directory,name)).href;
  const employee = moduleUrl('ui-feishu/server/employee-task-extension.mjs');
  const handler = moduleUrl('windows/server/request-handler.mjs');
  const routes = moduleUrl('windows/server/routes/conversation-routes.mjs');
  legacyMessages = (await import(moduleUrl('windows/server/routes/conversation-message-routes.mjs'))).createConversationMessageRoutes;
  legacyGate = (await import(moduleUrl('windows/server/http/maintenance-gate.mjs'))).createMaintenanceGate;
  expected = job;
  // Only these static dependencies of the legacy modules use the compatibility API.
  return registerHooks({ resolve(specifier, context, next) {
    if ((context.parentURL === employee && ['../kernel/task-kernel.mjs','../kernel/native-task-runtime.mjs'].includes(specifier))
      || (context.parentURL === routes && specifier === './conversation-message-routes.mjs')
      || (context.parentURL === handler && specifier === './http/maintenance-gate.mjs'))
      return { url: import.meta.url, shortCircuit: true };
    return next(specifier, context);
  } });
}

if (process.env.NEGUS_LEGACY_HOLD) {
  const job = process.env.NEGUS_LEGACY_HOLD;
  delete process.env.NEGUS_LEGACY_HOLD;
  await installLegacyBridge(path.resolve(path.dirname(process.argv[1]), '../..'), job);
}
