import fs from "node:fs";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { sendJson } from "./request-utils.mjs";

export function serviceBlockers(services, auto) {
  const tasks = auto && services.agentTasks?.releaseTurns ? services.agentTasks : null;
  return Object.entries(services).filter(([name, service]) => {
    if (!service) return false;
    if (tasks && name === 'agentTasks') return tasks.releaseBlocked();
    if (tasks && name === 'execution') return service.hasPendingWork(tasks.releaseTurns());
    return typeof service.hasPendingWork !== 'function' || service.hasPendingWork();
  }).map(([name]) => name);
}

// Close admission synchronously before taking the durable task checkpoint.
export const createMaintenanceGate = ({ projectRoot, tasks, execution, followUpQueue, isBusy, busyReasons = () => isBusy() ? ["active-work"] : [], pid = process.pid, now = Date.now }) => {
  const pending = new Set();
  let expiresAt = 0;
  const keyFile = path.join(projectRoot, "runtime", "maintenance-key");
  const localAuthorized = (request) => {
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket?.remoteAddress)) return false;
    try {
      const expected = Buffer.from(fs.readFileSync(keyFile, "utf8").trim());
      const received = Buffer.from(String(request.headers["x-negus-maintenance-key"] || ""));
      return expected.length >= 32 && expected.length === received.length && timingSafeEqual(expected, received);
    } catch { return false; }
  };
  const reasons = auto => { try { return [...(pending.size ? [`http:${pending.size}`] : []), ...busyReasons(auto)]; } catch { return ["busy-check-failed"]; } };
  let owner = '';
  let timer;
  const release = async job => {
    if (!owner && !tasks.releaseHold()) return;
    if (owner && owner !== job) throw Error('维护锁归属不同');
    // A release by the old process cancels the handoff. Only the new service continues it.
    if (!owner && tasks.releaseHold() === job) await execution?.resumeRestart?.(job, followUpQueue);
    else if (owner) await execution?.resumeRestart?.(job, null);
    await tasks.resumeRelease(job);
    clearTimeout(timer);
    owner = '';
    expiresAt = 0;
  };
  const handle = (request, response, url) => {
    if (url.pathname === "/api/maintenance") {
      if (!localAuthorized(request)) { sendJson(response, { error: "Local maintenance authorization required." }, 403); return true; }
      const job = url.searchParams.get('release');
      const handoff = url.searchParams.get('interrupt') === '1';
      const auto = !!tasks?.pauseRelease && (job || owner);
      const blockers = reasons(Boolean(auto));
      const busy = blockers.length > 0;
      const isDraining = expiresAt > now();
      if (job && tasks?.pauseRelease && ['POST', 'DELETE'].includes(request.method)) {
        const reply = () => sendJson(response, { protocol: 1, pid, root: projectRoot, release: job, draining: !!owner });
        const reject = error => sendJson(response, { blockers: [error.message], busy: true }, 409);
        if (request.method === 'DELETE') {
          void release(job).then(reply, reject);
        } else if ((!handoff && busy) || isDraining || owner || tasks.releaseHold()) {
          sendJson(response, { blockers, busy: true }, 409);
        } else {
          owner = job;
          expiresAt = now() + 60000;
          timer = setTimeout(() => { if (owner === job) void release(job).catch(() => {}); }, 60000);
          timer.unref?.();
          void tasks.pauseRelease(job, { handoff }).then(async () => {
            if (handoff) await execution?.checkpointRestart?.(job, tasks.ownsThread);
            const remaining = handoff ? [] : reasons(true);
            if (remaining.length || owner !== job || response.destroyed) throw Error(remaining.join(', ') || '维护许可已失效');
            reply();
          }).catch(async error => {
            try { if (owner === job) await release(job); } catch (failure) { reject(failure); return; }
            reject(error);
          });
        }
        return true;
      }
      if (owner && request.method !== 'GET') {
        sendJson(response, { blockers: ['发布维护中'], busy: true }, 409);
        return true;
      }
      if (request.method === "DELETE") expiresAt = 0;
      else if (request.method === "POST") {
        if (url.searchParams.get("interrupt") !== "1" && busy) { sendJson(response, { protocol: 1, pid, busy: true, blockers, draining: isDraining }, 409); return true; }
        expiresAt = now() + 60000;
      } else if (request.method !== "GET") {
        sendJson(response, { error: "Method not allowed" }, 405); return true;
      }
      sendJson(response, { protocol: 1, pid, root: projectRoot, releaseCoordination: true,
        taskPause: !!tasks?.pauseRelease, release: owner, held: tasks?.releaseHold?.(),
        restartTaskPause: !!tasks?.pauseRelease,
        autoBlockers: tasks?.pauseRelease && request.method === 'GET' ? reasons(true) : undefined,
        busy, blockers, draining: expiresAt > now() });
      return true;
    }
    const managed = url.pathname.startsWith("/api/") || url.pathname === "/mcp/muse";
    const holding = owner || tasks?.releaseHold?.();
    const stop = request.method === 'POST' && (url.pathname === '/api/tasks/action' || url.pathname === '/api/session/interrupt'
      || (url.pathname === '/api/session/status-panel' && url.searchParams.has('stop') && url.searchParams.get('section') === 'tasks'));
    const health = !owner && request.method === 'GET' && ['/api/project', '/api/version'].includes(url.pathname);
    if ((expiresAt > now() || holding) && managed && !(holding && (stop || health))) {
      response.setHeader("Retry-After", "5");
      sendJson(response, { error: "服务正在安全重启，请稍后重试。" }, 503);
      return true;
    }
    // Track both async reads (some resolve/create runtime bindings) and writes.
    // The long-lived event stream does not start work and must not block draining.
    if (managed) {
      pending.add(request);
    }
    return false;
  };
  handle.release = (request) => pending.delete(request);
  handle.runLocal = async operation => {
    if (expiresAt > now() || owner || tasks?.releaseHold?.()) throw Error('服务正在安全重启，请稍后重试。');
    pending.add(operation);
    try { return await operation(); }
    finally { pending.delete(operation); }
  };
  return handle;
};
