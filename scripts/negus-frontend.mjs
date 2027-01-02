import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { publishedSource, releaseChanges, sourceManifest, withSourceSnapshot } from "./negus-reviewed-source.mjs";
import { retainFrontend } from "./negus-frontend-retention.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sourceRoot, runtime, config, http, readJson, writeJson, run, withLock, spawnDetached, report } from "./negus-service-common.mjs";

const reportFrontend = data => report("negus-frontend", { ...data, jobId: process.env.NEGUS_FRONTEND_JOB });

const required = ["index.html", "version.json"];
export const validateBuild = async (directory) => {
  for (const name of required) await fs.access(path.join(directory, name));
  const version = await readJson(path.join(directory, "version.json"));
  if (!version?.buildId || !Number.isFinite(Date.parse(version.builtAt))) throw new Error("Invalid frontend version.");
  for (const name of required.filter((name) => name.endsWith(".html"))) {
    const html = await fs.readFile(path.join(directory, name), "utf8");
    const assets = [...html.matchAll(/(?:src|href)=["']\.?(\/assets\/[^"'?#]+)(?:[?#][^"']*)?["']/gu)];
    if (!assets.some((match) => match[1].endsWith(".js"))) throw new Error("Missing JavaScript entry: " + name);
    for (const [, url] of assets) {
      const asset = path.resolve(directory, "." + url);
      if (!asset.startsWith(path.resolve(directory) + path.sep)) throw new Error("Unsafe asset reference.");
      await fs.access(asset);
    }
  }
  return version;
};
const listFiles = async (directory, prefix = "") => {
  const entries = await fs.readdir(path.join(directory, prefix), { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    if (entry.isSymbolicLink()) throw new Error("Symlinks not allowed in frontend build.");
    const relative = path.join(prefix, entry.name);
    return entry.isDirectory() ? listFiles(directory, relative) : [relative];
  }));
  return nested.flat();
};
// Copy assets first and atomically replace each entry page last. Old hashed
// assets remain available to already-open browsers; never empty live dist.
export const publishBuild = async (source, destination) => {
  await validateBuild(source);
  const files = await listFiles(source);
  const rank = (name) => name === "version.json" ? 2 : name.endsWith(".html") ? 1 : 0;
  files.sort((a, b) => rank(a) - rank(b));
  for (const relative of files) {
    const target = path.join(destination, relative);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = target + ".publish-" + process.pid;
    await fs.copyFile(path.join(source, relative), tmp);
    await fs.rename(tmp, target);
  }
};
export async function buildFrontend(inputRoot, destination) {
  const cwd = path.join(inputRoot, 'ui-feishu');
  const modules = path.join(cwd, 'node_modules');
  // tsconfig has noEmit. Wait for both processes before validating or removing the stage.
  const options = { cwd, timeout: 180000, killSignal: "SIGKILL" };
  const results = await Promise.allSettled([
    run(process.execPath, [path.join(modules, 'typescript/bin/tsc'), '-b'], options),
    run(process.execPath, [path.join(modules, 'vite/bin/vite.js'), 'build',
      '--config', 'vite.config.ts', '--outDir', destination, '--emptyOutDir'], options),
  ]);
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  return validateBuild(destination);
}

export const runFrontendRelease = async (cfg, action, beforePublish = async () => {}, inputRoot = sourceRoot, source, onRollback = async () => {}) => {
  const history = path.join(runtime, "frontend-release.json");
  if (action === "restart" && !source && inputRoot === sourceRoot) {
    const active = (await readJson(path.join(runtime, "negus-release-state.json")))?.active;
    const baseline = active && (await readJson(path.join(active.directory, "release.json")))?.source;
    if (baseline) return withSourceSnapshot((dir, inventory) => {
      // A UI-only rebuild must never mark unpublished server edits as deployed.
      const files = Object.fromEntries(Object.entries(baseline.files).filter(([name]) => !name.startsWith("ui-feishu/")));
      for (const [name, hash] of Object.entries(inventory.files)) if (name.startsWith("ui-feishu/")) files[name] = hash;
      const commit = inventory.head.includes('+') ? inventory.head.split('+')[0] : undefined;
      return runFrontendRelease(cfg, action, beforePublish, dir, sourceManifest(commit, files), onRollback);
    }, undefined, Boolean(process.env.NEGUS_FRONTEND_JOB));
  }
  let previous;
  if (action === "rollback") {
    const prior = await readJson(history);
    previous = prior?.previous;
    if (!previous || !path.resolve(previous).startsWith(path.join(runtime, "frontend-backups") + path.sep)) {
      throw new Error("No valid previous frontend release.");
    }
    const current = await readJson(path.join(cfg.webRoot, "version.json"));
    await publishBuild(previous, cfg.webRoot);
    const version = await validateBuild(cfg.webRoot);
    const changes = prior.state === "published" && prior.version?.buildId === current?.buildId
      ? releaseChanges(current?.buildId, prior.source, prior.restoredSource) : null;
    await writeJson(history, { ...prior, state: "rolled-back", actual: version, changes });
    await reportFrontend({ state: "rolled-back", version });
    return;
  }
  const stage = path.join(runtime, "frontend-build-" + Date.now());
  const version = await buildFrontend(inputRoot, stage).catch(async error => {
    await fs.rm(stage, { recursive: true, force: true });
    throw error;
  });
  const fallback = await validateBuild(cfg.webRoot); // Preserve a known complete recovery copy.

  const active = (await readJson(path.join(runtime, "negus-release-state.json")))?.active;
  const backendId = active?.id;
  const restoredSource = await publishedSource(active, fallback.buildId);
  const changes = releaseChanges(fallback.buildId, restoredSource, source);
  previous = path.join(runtime, "frontend-backups", String(Date.now()));
  try {
    await fs.mkdir(path.dirname(previous), { recursive: true });
    await fs.cp(cfg.webRoot, previous, { recursive: true });
    await beforePublish(version);
  } catch (error) {
    await fs.rm(previous, { recursive: true, force: true });
    await fs.rm(stage, { recursive: true, force: true });
    throw error;
  }
  await writeJson(history, { previous, candidate: stage, state: "publishing", version });
  try {
    await publishBuild(stage, cfg.webRoot);
    const probe = await http(cfg, "/api/version");
    if (probe.status !== 200 || probe.body?.buildId !== version.buildId) {
      throw new Error("Live backend did not confirm published frontend version.");
    }
  } catch (error) {
    const expected=fallback.buildId;
    await onRollback(expected,error.message);
    let rollbackError;
    try { await publishBuild(previous,cfg.webRoot); } catch(e) { rollbackError=e.message; }
    const live=await http(cfg,"/api/version");
    const actual={buildId:live.status===200 ? live.body?.buildId : null};
    const restored=!rollbackError && actual.buildId===expected;
    const state=restored ? 'rolled-back' : 'rollback-failed';
    const reason=(restored ? '发布失败，已回退' : '发布失败，回退失败')+'：'+error.message+
      (restored ? '' : '；'+(rollbackError || ('预期 '+expected+'，版本接口 HTTP '+live.status)));
    const result={state,reason,actual};
    await writeJson(history,{previous,candidate:stage,...result,expected,backendId,
      restoredSource: restored ? restoredSource : undefined});
    await reportFrontend(result);
    return result;
  }
  await writeJson(history, { previous, candidate: stage, state: "published", version, backendId, source, restoredSource, changes });
  await retainFrontend(stage, cfg.webRoot);
  const result = { state: "published", version, backendRestarted: false, browserReloaded: false };
  await reportFrontend(result);
  return result;
};
export const main = async (args = process.argv.slice(2)) => {
  const action = args[0] || "restart";
  if (!["restart", "rollback", "check"].includes(action)) throw new Error("Use restart|rollback|check.");
  const cfg = await config();
  if (action === "check") { console.log(JSON.stringify(await validateBuild(cfg.webRoot))); return; }
  if (!args.includes("--worker")) {
    const jobId = randomUUID();
    const follow = args.includes("--follow");
    const child = await spawnDetached(fileURLToPath(import.meta.url), [action, "--worker"],
      "negus-frontend-worker.log", { NEGUS_FRONTEND_JOB: jobId }, [], follow);
    console.log(JSON.stringify({ state: "scheduled", action, jobId, workerPid: child.pid, result: "runtime/negus-frontend-result.json" }));
    if (follow) {
      // The worker closes IPC after recording the result and releasing the publication lock.
      if (child.connected) {
        try { await once(child, "disconnect", { signal: AbortSignal.timeout(300000) }); }
        catch (error) {
          if (error.name !== "AbortError") throw error;
          child.channel?.unref();
          throw Error("等待发布回执超过 5 分钟，请按原作业核对结果，勿重复发布 " + jobId);
        }
      }
      const result = await readJson(path.join(runtime, "negus-frontend-result.json"));
      if (result?.jobId !== jobId) throw new Error("缺少本次发布结果，请检查 negus-frontend-worker.log，作业 " + jobId);
      console.log(JSON.stringify(result));
      if (result.state !== (action === "rollback" ? "rolled-back" : "published")) process.exitCode = 1;
    }
    return;
  }
  await withLock("negus-service-operation", async () => {
    try { const result=await runFrontendRelease(cfg, action); if (result?.reason) process.exitCode=1;
    } catch (error) {
      await reportFrontend({ state: "failed", message: error.message });
      process.exitCode = 1;
    }
  });
  if (process.connected && process.env.NEGUS_FRONTEND_JOB) process.disconnect();
};
if (process.argv[1] && await fs.realpath(process.argv[1]) === await fs.realpath(fileURLToPath(import.meta.url))) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
