import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { root, runtime, serviceStateFile as stateFile, config, http, alive, identity, maintenanceKey, portOpen,
  readJson, writeJson, delay, withLock, detached, report } from "./negus-service-common.mjs";

const script = path.join(root, "windows", "server", "main.mjs");
export const checkBackend = async (cfg) => {
  const response = await http(cfg, "/api/project");
  if (response.status === 200 && response.body?.root === root && response.body?.mode === "interactive") {
    const ui = await http(cfg, "/");
    return { state: "healthy", frontend: ui.status === 200 && ui.type.includes("text/html") ? "healthy" : "unavailable" };
  }
  if (response.status === 401 || response.status === 403) return { state: "auth-error" };
  if (response.status !== 0) return { state: "unhealthy-or-foreign" };
  const occupied = await portOpen(cfg.port);
  if (occupied !== false) return { state: occupied ? "unhealthy-or-foreign" : "unknown" };
  if (alive(cfg.state?.pid)) return { state: "process-alive-not-ready" };
  return { state: "absent" };
};
export const startBackend = async (cfg, entryScript, loaderScript) => {
  const health = await checkBackend(cfg);
  if (health.state === "healthy") return health;
  if (health.state !== "absent") throw new Error("Refusing start: " + health.state);
  await fs.access(path.join(cfg.webRoot, "index.html"));
  if (process.platform === "win32") {
    // main.mjs writes its own service state in managed-device mode.
    const pid = await detached(script, ["--managed-device", "--port", String(cfg.port),
      "--observer-port", String(cfg.observerPort), "--project", cfg.project, "--web-root", cfg.webRoot],
      "negus-web-demo.log", { NEGUS_BIND_HOST: process.env.NEGUS_BIND_HOST || "127.0.0.1" });
    return waitForBackend(cfg, pid);
  }
  const active = await readJson(path.join(runtime, "negus-release-state.json"));
  const entry = entryScript || active?.active?.entryScript || script;
  const loader = entryScript ? loaderScript : active?.active?.loaderScript;
  await fs.access(entry);
  if (!entryScript && active?.active) {
    const { verifyRelease } = await import("./negus-releases.mjs");
    await verifyRelease(active.active);
    // Normal recovery preserves the independently published frontend.
    // Version deployment and rollback publish their matching UI in the supervisor.
  }
  const pid = await detached(entry, ["--port", String(cfg.port), "--observer-port", String(cfg.observerPort),
    "--project", cfg.project, "--project-root", root, "--web-root", cfg.webRoot,
    "--token", cfg.token, "--device-name", cfg.deviceName], "negus-web-demo.log",
    { NEGUS_INSTALL_ROOT: root, NEGUS_UI_STATE_ROOT: path.join(runtime, "ui-feishu"), NEGUS_BIND_HOST: "127.0.0.1" },
    loader ? ["--import", loader] : []);
  const owner = await identity(pid, entry);
  const state = { pid, entryScript: entry, ...(loader ? { loaderScript: loader } : {}), port: cfg.port, startedAt: new Date().toISOString(), processStarted: owner?.started,
    observerPort: cfg.observerPort, project: cfg.project, webRoot: cfg.webRoot, deviceName: cfg.deviceName };
  await writeJson(stateFile, state);
  cfg.state = state;
  return waitForBackend(cfg, pid);
};
const waitForBackend = async (cfg, pid) => {
  for (let i = 0; i < 30; i++) {
    const health = await checkBackend(cfg);
    if (!alive(pid)) throw new Error("New backend exited; inspect negus-web-demo.log locally.");
    if (health.state === "healthy") return { state: "started", pid, frontend: health.frontend };
    await delay(1000);
  }
  throw new Error("Backend did not become ready; not killing or spawning another process.");
};
export const stopOwnedBackend = async (cfg) => {
  const pid = cfg.state?.pid;
  const entry = cfg.state?.entryScript || script;
  let owner;
  if (alive(pid)) {
    owner = await identity(pid, entry);
    if (!owner || (cfg.state.processStarted && cfg.state.processStarted !== owner.started)) throw new Error("Process identity changed; refusing stop.");
    process.kill(pid, "SIGTERM");
  }
  for (let i = 0; i < 35; i++) {
    if (i === 30 && alive(pid)) {
      const current = await identity(pid, entry);
      if (current && current.started !== owner?.started) throw new Error("Process identity changed; refusing forced stop.");
      if (current) {
        console.warn(JSON.stringify({ state: "forcing-exit", pid, at: new Date().toISOString() }));
        process.kill(pid, "SIGKILL");
      }
    }
    if (!alive(pid) && (await portOpen(cfg.port)) === false) {
      const latest = await readJson(stateFile);
      if (latest?.pid === pid) await writeJson(stateFile, { port: cfg.port });
      cfg.state = null;
      return;
    }
    await delay(1000);
  }
  throw new Error("Stopped process or port could not be released; refusing a competing service.");
};
export async function resumeReleaseTasks(cfg, job) {
  const key = await maintenanceKey();
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await http(cfg, '/api/maintenance?release=' + encodeURIComponent(job), { method: 'DELETE', key });
    if (result.status === 200 && result.body?.pid === cfg.state?.pid && result.body?.root === root
      && result.body.release === job && !result.body.draining) return;
    if (result.status && result.status < 500) break;
  }
  throw Error('原任务续办未获确认，核对维护作业 ' + job);
}
export const stopWhenIdle = async (cfg, { stop = stopOwnedBackend, releaseId, handoff = false, beforeStop = async () => {}, onStopping = async () => {} } = {}) => {
  const current = await checkBackend(cfg);
  if (current.state === "absent") return;
  if (current.state !== "healthy") throw new Error("Cannot prove safe shutdown: " + current.state);
  const key = await maintenanceKey();
  const initial = await http(cfg, "/api/maintenance", { key });
  const supported = initial.body?.protocol === 1 && initial.body?.root === root;
  if (!supported) {
    if (!handoff || initial.status !== 404) throw new Error("Old backend requires an explicitly authorized --handoff and a verified fallback release.");
    await beforeStop();
    await onStopping();
    await stopOwnedBackend(cfg);
    return;
  }
  if (initial.body.pid !== cfg.state?.pid) throw new Error("Service PID differs from recorded PID; refusing shutdown.");
  if (releaseId && !handoff && !initial.body.taskPause && initial.body.busy)
    throw Object.assign(Error('首次切换：旧版仅支持空闲维护，保留运行任务，待旧门禁空闲后重试'), {deferred:true});
  let pause = releaseId && initial.body.taskPause;
  const requestStop = () => {
    const suffix = pause ? '?release=' + encodeURIComponent(releaseId) + (handoff ? '&interrupt=1' : '') : handoff ? '?interrupt=1' : '';
    return http(cfg, "/api/maintenance" + suffix, { method: "POST", key, timeout: pause ? 40000 : 5000 });
  };
  let prepared = await requestStop();
  if (prepared.status === 409 && handoff && pause && !initial.body.restartTaskPause) {
    // First upgrade: the previous backend couples checkpointing to the idle gate.
    pause = false;
    prepared = await requestStop();
  }
  if (prepared.status === 409 && !handoff)
    throw Object.assign(Error("本次维护暂缓：" + (prepared.body?.blockers || ["服务仍有活动"]).join("、")), { deferred: true });
  if (prepared.status !== 200 || !prepared.body?.draining || prepared.body.pid !== cfg.state.pid
    || (pause && prepared.body.release !== releaseId)) {
    if (pause && prepared.status !== 409) await resumeReleaseTasks(cfg, releaseId);
    throw new Error("重启交接失败，服务仍在运行：" + (prepared.body?.blockers || ['维护许可未取得']).join('、'));
  }
  try {
    if (!handoff) {
      await beforeStop();
      const confirm = await http(cfg, "/api/maintenance", { key });
      if (confirm.status !== 200 || (pause && confirm.body?.release !== releaseId) || confirm.body?.busy || !confirm.body?.draining || confirm.body.pid !== cfg.state.pid) throw new Error("Activity changed while draining; backend left running.");
    } else await beforeStop();
    await onStopping();
    await stop(cfg);
    return pause ? releaseId : null;
  } finally {
    if (alive(cfg.state?.pid)) {
      if (pause) await resumeReleaseTasks(cfg, releaseId);
      else await http(cfg, "/api/maintenance", { method: "DELETE", key });
    }
  }
};
export const backendAction = async (action) => withLock("negus-service-operation", async () => {
  const cfg = await config();
  if (action === "recover" || action === "start") {
    const health = await checkBackend(cfg);
    if (health.state !== "absent") return health;
    return startBackend(cfg);
  }
  if (action === "restart" || action === "stop") {
    await stopWhenIdle(cfg);
    return action === "stop" ? { state: "stopped" } : startBackend(cfg);
  }
  throw new Error("Unknown backend action.");
});
export const main = async (args = process.argv.slice(2)) => {
  const action = args[0] || "check";
  if (action === "check") {
    const result = await checkBackend(await config());
    console.log(JSON.stringify(result));
    if (result.state !== "healthy" || result.frontend !== "healthy") process.exitCode = 1;
    return;
  }
  if (!["start", "recover", "restart", "stop"].includes(action)) throw new Error("Use check|start|recover|restart|stop.");
  if (action === "restart" && !args.includes("--worker")) return (await import("./negus-supervisor.mjs")).main(["restart", ...args.slice(1)]);
  if (action === "stop" && !args.includes("--worker")) {
    const workerPid = await detached(fileURLToPath(import.meta.url), [action, "--worker"], "negus-backend-worker.log");
    console.log(JSON.stringify({ state: "scheduled", action, workerPid, result: "runtime/negus-backend-result.json" }));
    return;
  }
  try {
    const result = await backendAction(action);
    await report("negus-backend", { action, ...result });
    if (!["healthy", "started", "stopped"].includes(result.state)) process.exitCode = 1;
  } catch (error) {
    await report("negus-backend", { action, state: "failed", message: error.message });
    process.exitCode = 1;
  }
};
if (process.argv[1] && await fs.realpath(process.argv[1]) === await fs.realpath(fileURLToPath(import.meta.url))) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
