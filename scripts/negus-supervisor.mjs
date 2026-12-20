import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { root, runtime, config, http, readJson, writeJson, withLock, spawnDetached, report, alive } from "./negus-service-common.mjs";
import { checkBackend, startBackend, stopOwnedBackend, stopWhenIdle, resumeReleaseTasks } from "./negus-backend.mjs";
import { publishedSource, releaseChanges, sourceInventory, sourceVersion } from "./negus-reviewed-source.mjs";
import { retainFrontend } from "./negus-frontend-retention.mjs";
import { publishBuild, validateBuild } from "./negus-frontend.mjs";
import { snapshotRelease, verifyRelease, releaseStateFile } from "./negus-releases.mjs";
const baselineFile = path.join(runtime, "negus-release-baseline.json");
const preparedFile = path.join(runtime, "negus-release-prepared.json");
const jobFile = path.join(runtime, "negus-restart-job.json");

// Export the state machine for failure-injection tests. No retry can launch a
// second process until the failed attempt has been confirmed stopped.
export const restartWithRecovery = async ({ stop, resume, ...options }) => {
  const paused = await stop();
  const result = await launchWithRecovery(options);
  // Outside launch retries: a lost resume receipt must never trigger another restart.
  if (paused && resume) await resume(paused);
  return result;
};
const launchWithRecovery = async ({ launch, cleanFailed, publish, saveActive, record, candidate, fallback }) => {
  const failures = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    await record({ phase: "starting", attempt, releaseId: candidate.id });
    try {
      await publish(candidate);
      const result = await launch(candidate);
      await saveActive(candidate, fallback);
      return { state: "started", attempts: attempt, releaseId: candidate.id, ...result };
    } catch {
      failures.push({ attempt, message: "Candidate did not complete startup/health validation." });
      // If ownership or graceful shutdown cannot be proven, abort rather than
      // spawn another backend on the same data/port.
      await cleanFailed();
    }
  }
  await record({ phase: "rolling-back", attempts: 3, failures, releaseId: fallback.id });
  await publish(fallback);
  const result = await launch(fallback);
  await saveActive(fallback, null);
  return { state: "rolled-back", attempts: 3, releaseId: fallback.id, failures, ...result };
};
export const prepareRelease = async (revision, fixed) => {
  const state = await readJson(releaseStateFile, {});
  // A standalone installation can have a verified pre-upgrade snapshot before its first managed restart.
  let fallback = state.active || (!revision && await readJson(baselineFile));
  if (fallback) {
    await verifyRelease(fallback);
  }
  else {
    if (!revision) throw new Error("首次升级须先用改动前的安装包执行 baseline，或用 prepare --fallback-revision 指定回退提交。");
    const previous = await readJson(preparedFile);
    const previousManifest = previous?.fallback && await readJson(path.join(previous.fallback.directory, "release.json"));
    if (previousManifest?.revision === revision) { fallback = previous.fallback; await verifyRelease(fallback); }
    else fallback = await snapshotRelease({ revision });
  }
  const candidate = await snapshotRelease({ build: true, ...fixed });
  const prepared = { candidate, fallback, at: new Date().toISOString() };
  return prepared;
};
const prepare = async revision => withLock("negus-service-operation", async () => {
  const prepared = await prepareRelease(revision);
  const { candidate, fallback } = prepared;
  await writeJson(preparedFile, prepared);
  return { state: "prepared", candidate: candidate.id, fallback: fallback.id };
});
export const initializeManagedRelease = async () => {
  const state = await readJson(releaseStateFile, {});
  if (state.active) { await verifyRelease(state.active); return; }
  // New deployments have no old process to recover. Capture and preflight the
  // installed build before starting it, so later upgrades have a real fallback.
  const active = await snapshotRelease({ build: true });
  await publishBuild(path.join(active.directory, "ui-feishu/dist"), (await config()).webRoot);
  await writeJson(releaseStateFile, { active, previous: null, at: new Date().toISOString() });
};
export const runReleaseJob = async (job, { beforeStop, progress } = {}) => {
  const cfg = await config();
  if ((cfg.state?.pid || null) !== job.expectedPid) throw new Error("Backend PID changed after scheduling; restart cancelled.");
  const candidateManifest = await verifyRelease(job.candidate);
  const fallbackManifest = await verifyRelease(job.fallback);
  const buildId = (await readJson(path.join(cfg.webRoot, "version.json")))?.buildId;
  const baseline = await publishedSource(job.fallback, buildId);
  const health = await checkBackend(cfg);
  if (health.state !== "healthy" && health.state !== "absent") throw new Error("Backend health/ownership uncertain; production was not stopped.");
  // Durable fallback pointer is written BEFORE stopping the old service. If
  // this worker dies, watchdog/start recovers the verified fallback, not source.
  await writeJson(releaseStateFile, { active: job.fallback, previous: null, at: new Date().toISOString() });
  const record = async (change) => {
    Object.assign(job, change, { updatedAt: new Date().toISOString() });
    await writeJson(jobFile, job);
    await progress?.(change);
  };
  await record({ phase: job.handoff ? "handoff" : "checking-handoff" });
  const result = await restartWithRecovery({
    candidate: job.candidate, fallback: job.fallback,
    stop: () => stopWhenIdle(cfg, { releaseId: job.id, handoff: job.handoff,
      beforeStop, onStopping: () => record({ phase: "stopping" }) }),
    resume: id => resumeReleaseTasks(cfg, id),
    cleanFailed: () => stopOwnedBackend(cfg),
    publish: (release) => publishBuild(path.join(release.directory, "ui-feishu/dist"), cfg.webRoot),
    launch: async (release) => {
      const started = await startBackend(cfg, release.entryScript, release.loaderScript);
      const version = await validateBuild(path.join(release.directory, "ui-feishu/dist"));
      const [status, liveVersion] = await Promise.all([checkBackend(cfg), http(cfg, "/api/version")]);
      if (status.state !== "healthy" || status.frontend !== "healthy" || liveVersion.status !== 200 ||
          liveVersion.body?.buildId !== version.buildId) throw new Error("Release health validation failed.");
      return { pid: started.pid || cfg.state?.pid, buildId: version.buildId };
    },
    saveActive: (active, previous) => {
      const manifest = active.id === job.candidate.id ? candidateManifest : fallbackManifest;
      const changes = releaseChanges(buildId, baseline, manifest.source);
      return writeJson(releaseStateFile, { active, previous, changes, at: new Date().toISOString() });
    },
    record,
  });
  if (result.state === "started") await retainFrontend(path.join(job.candidate.directory, "ui-feishu/dist"), cfg.webRoot);
  await record({ phase: "completed", outcome: result.state, pid: result.pid });
  await report("negus-backend", { action: "restart", jobId: job.id, ...result });
  return result;
};
export const main = async (args = process.argv.slice(2)) => {
  if (process.platform !== "darwin") throw new Error("Managed restart currently supports macOS only.");
  const action = args[0] || "status";
  if (action === "status") {
    const job = await readJson(jobFile);
    console.log(JSON.stringify({ job: job && { id: job.id, phase: job.phase, outcome: job.outcome, workerPid: job.workerPid, workerAlive: alive(job.workerPid), updatedAt: job.updatedAt, message: job.message },
      result: await readJson(path.join(runtime, "negus-backend-result.json")),
      releases: await readJson(releaseStateFile) }));
    return;
  }
  if (action === "baseline") return withLock("negus-service-operation", async () => {
    if ((await readJson(releaseStateFile))?.active || await readJson(baselineFile)) throw Error("已有回退快照");
    const fallback = await snapshotRelease();
    await writeJson(baselineFile, fallback);
    console.log(JSON.stringify({ state: "baseline", fallback: fallback.id }));
  });
  if (action === "prepare") {
    const at = args.indexOf("--fallback-revision");
    console.log(JSON.stringify(await prepare(at >= 0 ? args[at + 1] : undefined)));
    return;
  }
  if (action === "restart" && args.includes("--when-idle"))
    throw new Error("已移除 restart --when-idle。自动发布用 negus-release-request.mjs 登记；明确重启用 restart。");
  if (action === "restart") return withLock("negus-restart-schedule", async () => {
    const existing = await readJson(jobFile);
    if (existing && !["completed", "failed"].includes(existing.phase) && alive(existing.workerPid)) throw new Error("A restart worker is already running.");
    let prepared = await readJson(preparedFile);
    if (prepared) {
      const { source } = await verifyRelease(prepared.candidate);
      const active = (await readJson(releaseStateFile))?.active;
      if (!source || (active && active.id !== prepared.fallback.id)
          || sourceVersion(null, source) !== sourceVersion(null, await sourceInventory())) prepared = null;
    }
    if (!prepared) {
      await prepare();
      prepared = await readJson(preparedFile);
    }
    await verifyRelease(prepared.fallback);
    const cfg = await config();
    const job = { ...prepared, id: Date.now() + "-" + process.pid, expectedPid: cfg.state?.pid || null,
      handoff: true, phase: "scheduled", scheduledAt: new Date().toISOString() };
    // The worker itself runs from the candidate snapshot, so edits to working
    // source after handoff cannot remove its recovery implementation.
    const worker = path.join(prepared.candidate.directory, "scripts/negus-supervisor.mjs");
    const child = await spawnDetached(worker, ["worker", job.id], "negus-backend-worker.log", { NEGUS_INSTALL_ROOT: root }, [], true);
    try {
      job.workerPid = child.pid;
      await fs.rm(preparedFile, { force: true });
      await writeJson(jobFile, job);
      console.log(JSON.stringify({ state: "scheduled", action: "restart", jobId: job.id, workerPid: child.pid,
        result: "runtime/negus-backend-result.json" }));
    } finally {
      if (child.connected) child.disconnect();
    }
    return;
  });
  if (action === "worker") {
    // Parent closes IPC after the atomic job write. An aborted handoff must fail closed.
    if (process.connected) await once(process, "disconnect");
    const job = await readJson(jobFile);
    if (job?.id !== args[1] || job?.phase !== "scheduled" || job.workerPid !== process.pid)
      throw new Error("Restart job changed before handoff.");
    try { await withLock("negus-service-operation", () => runReleaseJob(job)); }
    catch (error) {
      await writeJson(jobFile, { ...job, phase: "failed", message: error.message, updatedAt: new Date().toISOString() });
      await report("negus-backend", { action: "restart", state: "failed", jobId: job.id, message: error.message });
      process.exitCode = 1;
    }
    return;
  }
  throw new Error("Use baseline|prepare [--fallback-revision SHA]|restart [--handoff]|status.");
};
if (process.argv[1] && await fs.realpath(process.argv[1]) === await fs.realpath(fileURLToPath(import.meta.url))) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
