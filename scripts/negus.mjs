import { initializeCredentials, startManaged } from "./negus-deployment.mjs";
import { spawnSync } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import { promises as fs } from "node:fs";
import { checkBackend } from "./negus-backend.mjs";
import path from "node:path";
import zlib from "node:zlib";
import { root, runtime as runtimeRoot, sourceRoot as projectRoot, config, readJson, run } from "./negus-service-common.mjs";

const serverScript = path.join(root, "windows", "server", "main.mjs");
const command = process.argv[2] || "status";
const runtimeDirectories = ["uploads", "group-rooms", "employee-conversations", "agent-artifacts"];

const fail = (message) => {
  console.error(`[ERROR] ${message}`);
  process.exitCode = 1;
};

const initialize = async () => {
  const required = [serverScript, path.join(projectRoot, "ui-feishu", "package.json"), path.join(projectRoot, "employees")];
  const missing = [];
  for (const entry of required) {
    if (!await fs.stat(entry).then(() => true).catch(() => false)) missing.push(path.relative(projectRoot, entry));
  }
  if (missing.length) throw new Error(`Required project files are missing: ${missing.join(", ")}. Use a complete repository checkout.`);
  await fs.mkdir(runtimeRoot, { recursive: true });
  await Promise.all(runtimeDirectories.map((entry) => fs.mkdir(path.join(runtimeRoot, entry), { recursive: true })));
  await initializeCredentials();
  console.log(`[OK] Runtime initialized: ${runtimeRoot}`);
};

const diagnosticCheck = async (component, check) => {
  try {
    return { component, status: "OK", detail: await check() };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { component, status: "FAIL", detail: detail.replace(/\s+/gu, " ").slice(0, 320) };
  }
};

const checkRuntimeStorage = async () => {
  const entries = ["runtime", ...runtimeDirectories.map((entry) => `runtime/${entry}`)];
  for (const entry of entries) {
    const target = entry === "runtime" ? runtimeRoot : path.join(projectRoot, entry);
    const stats = await fs.stat(target).catch(() => null);
    if (!stats?.isDirectory()) throw new Error(`Missing runtime directory: ${entry}`);
    await fs.access(target, fsConstants.W_OK);
  }
  const marker = path.join(runtimeRoot, `.negus-diagnose-${process.pid}-${Date.now()}`);
  try {
    await fs.writeFile(marker, "diagnostic\n", { flag: "wx" });
  } finally {
    await fs.rm(marker, { force: true });
  }
  return "required directories are writable";
};

const checkServer = async () => {
  const health = await checkBackend(await config());
  if (health.state !== "healthy" || health.frontend !== "healthy") {
    throw new Error("Negus: " + health.state + (health.frontend ? ", frontend: " + health.frontend : ""));
  }
  return "API and UI route are responding";
};

const checkAppServer = async () => {
  const { createAppServerClient } = await import("../windows/server/execution/app-server-client.mjs");
  const client = createAppServerClient({ label: "diagnose", requestTimeoutMs: 7000, workingDirectory: projectRoot });
  try {
    await client.request("thread/list", {}, { timeoutMs: 7000 });
    return "Codex app-server accepted thread/list";
  } finally {
    client.close();
  }
};

const diagnose = async () => {
  const results = await Promise.all([
    diagnosticCheck("Frontend build", async () => {
      const file = path.join((await config()).webRoot, "index.html");
      const stats = await fs.stat(file);
      if (!stats.isFile()) throw new Error("ui-feishu/dist/index.html is not a file");
      return `index.html present (${stats.size} bytes)`;
    }),
    diagnosticCheck("Node service", checkServer),
    diagnosticCheck("Codex app-server", checkAppServer),
    diagnosticCheck("Runtime storage", checkRuntimeStorage),
  ]);
  for (const result of results) console.log(`[${result.status}] ${result.component}: ${result.detail}`);
  if (results.some((result) => result.status === "FAIL")) process.exitCode = 1;
};

const build = () => {
  // Windows must run the pnpm.cmd shim through cmd. Keep paths out of the shell.
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? "cmd.exe" : "pnpm",
    windows ? ["/d", "/c", "pnpm.cmd run build"] : ["run", "build"],
    { cwd: path.join(projectRoot, "ui-feishu"), stdio: "inherit", timeout: 180000, killSignal: "SIGKILL" });
  if (result.error?.code === "ETIMEDOUT") throw Error("前端构建超过 180 秒，请检查构建日志");
  if (result.error) throw new Error(`pnpm is required to build the UI: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status || 1);
};

const status = async () => {
  const cfg = await config();
  const health = await checkBackend(cfg);
  if (health.state === "healthy") console.log(`[OK] Negus is ready on port ${cfg.port}. Frontend: ${health.frontend}.`);
  else console.log(`[WARN] Negus on port ${cfg.port}: ${health.state}.`);
};

try {
  if (["start", "init", "diagnose"].includes(command) && !zlib.zstdDecompressSync) {
    throw new Error(`Node ${process.version} lacks Zstandard support. Use Node 24 LTS (${process.execPath}).`);
  }
  if (command === "build") build();
  else if (command === "rebuild") await (await import("./negus-frontend.mjs")).main(
    process.argv.includes("--follow") ? ["restart", "--follow"] : ["restart"]);
  else if (command === "init") await initialize();
  else if (command === "start") {
    const verifyPublic = process.argv.includes("--public");
    const ingress = verifyPublic && await readJson(path.join(runtimeRoot, "negus-tunnel.json"));
    if (verifyPublic && !ingress?.deviceId) {
      throw new Error("Set the device ID first using scripts/devices/configure.mjs <device-id>.");
    }
    console.log(JSON.stringify(await startManaged({ initialize })));
    if (verifyPublic) await run(process.execPath,
      ["scripts/devices/configure.mjs", ingress.deviceId, "--public", "60"], { cwd: projectRoot });
  }
  else if (command === "stop") await (await import("./negus-backend.mjs")).main(["stop"]);
  else if (command === "restart") await (await import("./negus-supervisor.mjs")).main(["restart", ...process.argv.slice(3)]);
  else if (command === "status") await status();
  else if (command === "diagnose") await diagnose();
  else fail(`Unknown command: ${command}`);
} catch (error) {
  fail(error.message || String(error));
}
