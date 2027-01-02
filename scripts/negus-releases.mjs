import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { root, sourceRoot, runtime, readJson, writeJson, http, delay } from "./negus-service-common.mjs";
import { buildFrontend, validateBuild } from "./negus-frontend.mjs";
import { copyInstalledModules, withSourceSnapshot } from "./negus-reviewed-source.mjs";
const exec = promisify(execFile);
export const releaseStateFile = path.join(runtime, "negus-release-state.json");
export const releasesRoot = path.join(runtime, "releases");
const codePaths = [
  "windows/server", "windows/scripts", "scripts", "ui-feishu/package.json",
  "ui-feishu/shared/features/conversations/model/providerSwitchText.js",
  "ui-feishu/shared/features/execution/model/notices.js",
  "ui-feishu/shared/features/intelligence-efficiency/data/intelligenceEfficiencyApi.mjs",
];
const digestTree = async (directory) => {
  const hash = createHash("sha256");
  const walk = async (relative = "") => {
    for (const name of (await fs.readdir(path.join(directory, relative))).sort()) {
      if (!relative && name === "release.json") continue;
      const key = path.join(relative, name), file = path.join(directory, key), stat = await fs.lstat(file);
      hash.update(key + "\0");
      if (stat.isSymbolicLink()) {
        const link = await fs.readlink(file);
        const resolved = path.resolve(path.dirname(file), link);
        if (!resolved.startsWith(directory + path.sep)) throw new Error("Release has an external symlink: " + key);
        hash.update("link:" + link);
      } else if (stat.isDirectory()) await walk(key);
      else hash.update(await fs.readFile(file));
    }
  };
  await walk();
  return hash.digest("hex");
};
export const verifyRelease = async (release) => {
  if (!release?.directory || !path.resolve(release.directory).startsWith(releasesRoot + path.sep)) throw new Error("Invalid release directory.");
  const manifest = await readJson(path.join(release.directory, "release.json"));
  if (!manifest?.verifiedAt || manifest.digest !== await digestTree(release.directory)) throw new Error("Release missing verification or changed since verification.");
  const legacy = release.entryScript === path.join(release.directory, "windows/scripts/remote-room-demo.mjs");
  if (legacy) {
    const loader = path.join(release.directory, "ui-feishu/server/register.mjs");
    if (release.loaderScript !== loader || manifest.loaderScript !== loader) throw new Error("Invalid release loader.");
    await fs.access(loader);
  } else if (release.loaderScript || release.entryScript !== path.join(release.directory, "windows/server/main.mjs")) {
    throw new Error("Invalid release entry.");
  }
  await validateBuild(path.join(release.directory, "ui-feishu/dist"));
  return manifest;
};
const freePort = async () => {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
};
export const smokeRelease = async (release, inputRoot = sourceRoot) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "negus-release-check-"));
  let child, exited = false;
  const logPath = path.join(runtime, "release-check-" + release.id + ".log");
  const log = await fs.open(logPath, "a", 0o600);
  try {
    await fs.cp(path.join(inputRoot, "employees"), path.join(directory, "employees"), {
      recursive: true, filter: async (file) => (await fs.stat(file)).isDirectory() || path.basename(file) === "employee.json",
    });
    await fs.mkdir(path.join(directory, "runtime"), { recursive: true });
    await fs.mkdir(path.join(directory, "codex"), { recursive: true });
    await fs.mkdir(path.join(directory, "sessions"), { recursive: true });
    const port = await freePort(), token = randomBytes(24).toString("hex");
    const imports = release.loaderScript ? ["--import", release.loaderScript] : [];
    child = spawn(process.execPath, [...imports, release.entryScript, "--project-root", directory, "--port", String(port),
      "--web-root", path.join(release.directory, "ui-feishu/dist"), "--token", token], {
      cwd: directory, stdio: ["ignore", log.fd, log.fd],
      env: { ...process.env, NEGUS_INSTALL_ROOT: directory, NEGUS_UI_STATE_ROOT: path.join(directory, "runtime/ui-feishu"), CODEX_HOME: path.join(directory, "codex"), CODEX_SESSION_DIR: path.join(directory, "sessions") },
    });
    child.once("exit", () => { exited = true; });
    child.once("error", () => { exited = true; });
    const cfg = { port, token };
    const expected = await validateBuild(path.join(release.directory, "ui-feishu/dist"));
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      if (exited) throw new Error("Release preflight process exited; inspect " + path.basename(logPath));
      const [api, ui, version] = await Promise.all(["/api/project", "/", "/api/version"]
        .map(url => http(cfg, url, { timeout: 1000 })));
      if (api.status === 200 && api.body?.root === directory && ui.status === 200 && version.body?.buildId === expected.buildId) { healthy = true; break; }
      await delay(250);
    }
    if (!healthy) throw new Error("Release preflight did not become healthy; production was not stopped.");
  } finally {
    if (child && !exited) {
      // Only the isolated preflight child. Timers cap a hung shutdown.
      for (const [signal, timeout] of [["SIGTERM", 10000], ["SIGKILL", 2000]]) {
        if (exited) break;
        const stopped = once(child, "exit", { signal: AbortSignal.timeout(timeout) });
        child.kill(signal);
        await stopped.catch(error => { if (error.name !== "AbortError") throw error; });
      }
    }
    await log.close();
    if (!child || exited) await fs.rm(directory, { recursive: true, force: true });
    if (child && !exited) throw new Error("Cannot confirm isolated preflight exit.");
  }
};
export const snapshotRelease = async ({ revision, build = false, fixedRoot, source } = {}) => {
  // Explicit full rebuild also establishes a trustworthy baseline for older installations.
  if (build && !fixedRoot) {
    return withSourceSnapshot((dir, inventory) =>
      snapshotRelease({ revision, build, fixedRoot: dir, source: inventory }));
  }
  const inputRoot=fixedRoot || sourceRoot;
  await fs.mkdir(releasesRoot, { recursive: true });
  const id = Date.now() + "-" + randomUUID().slice(0, 8);
  const directory = path.join(releasesRoot, id);
  await fs.mkdir(directory);
  try {
    return await assembleRelease({ directory, id, revision, inputRoot, build, source });
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true });
    throw error;
  }
};

async function assembleRelease({ directory, id, revision, inputRoot, build, source }) {
  if (revision) {
    const git = process.env.NEGUS_GIT_BIN || "git";
    const { stdout } = await exec(git, ["rev-parse", "--verify", revision + "^{commit}"], { cwd: sourceRoot });
    const sha = stdout.trim();
    if (!/^[a-f0-9]{40,64}$/u.test(sha)) throw new Error("Invalid baseline revision.");
    // This fallback is validated against installed dependencies; no dependency changes during restart.
    const archive = path.join(directory, "source.tar");
    await exec(git, ["archive", "--format=tar", "--output=" + archive, sha, "windows/server", "windows/scripts", "scripts", "package.json", "ui-feishu"], { cwd: sourceRoot });
    await exec("/usr/bin/tar", ["-xf", archive, "-C", directory]);
    await fs.rm(archive);
    revision = sha;
  } else {
    const plugins = path.join(inputRoot, 'negus-plugins');
    if (await fs.stat(plugins).catch(error => { if (error.code !== 'ENOENT') throw error; })) {
      await fs.cp(plugins, path.join(directory, 'negus-plugins'), { recursive: true });
    }
    for (const relative of codePaths) await fs.cp(path.join(inputRoot, relative), path.join(directory, relative), { recursive: true, verbatimSymlinks: true });
    await fs.copyFile(path.join(inputRoot, "package.json"), path.join(directory, "package.json"));
  }
  // Check the assembled package, not the checkout; older releases stay rollbackable.
  if (build) for (const name of ["AGENTS.md", "base-instructions.txt"]) {
    const promptPath = path.join(directory, "windows/server", name);
    const prompt = await fs.readFile(promptPath, "utf8").catch(error => {
      throw new Error(`发布包缺少或无法读取 windows/server/${name}`, { cause: error });
    });
    if (!prompt.trim()) throw new Error(`发布包 windows/server/${name} 为空`);
  }
  await copyInstalledModules(inputRoot, directory);
  const webRoot = path.join(directory, "ui-feishu/dist");
  if (build) {
    await buildFrontend(inputRoot, webRoot);
  } else {
    await fs.cp(path.join(inputRoot, "ui-feishu/dist"), webRoot, { recursive: true, verbatimSymlinks: true });
    await validateBuild(webRoot);
  }
  const release = { id, directory, entryScript: path.join(directory, "windows/server/main.mjs") };
  await smokeRelease(release,inputRoot);
  await writeJson(path.join(directory, "release.json"), { ...release, source, revision: revision || "working-copy", verifiedAt: new Date().toISOString(), digest: await digestTree(directory) });
  return release;
};
