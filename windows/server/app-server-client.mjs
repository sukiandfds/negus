import { conversationContext } from "./conversation-context.mjs";
import { executionParams } from "../../ui-feishu/server/execution-policy.mjs";
import { cloudflareMcpArguments } from './connections/cloudflare-runtime.mjs';
import { imageMcpArguments } from "./image-generation/image-runtime.mjs";
import { githubEnvironment } from "./github-runtime.mjs";
import { computerMcpArguments, nativeComputerMcpArguments } from "./computer-control/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import TOML from "@iarna/toml";
import { requestWithNeutralIdentity, sharedModelCatalogArguments } from './model-catalog.mjs';

// Scan each incoming chunk once; assemble an incomplete JSONL record only at its newline.
export const createProtocolLineReader = () => {
  let parts = [];
  return chunk => {
    const lines = [];
    let start = 0, newline;
    while ((newline = chunk.indexOf("\n", start)) >= 0) {
      const segment = chunk.slice(start, newline);
      const line = parts.length ? [...parts, segment].join("") : segment;
      parts = [];
      lines.push(line.trim());
      start = newline + 1;
    }
    if (start < chunk.length) parts.push(chunk.slice(start));
    return lines;
  };
};

export const streamRetryArguments = (home) => {
  let config;
  try { config = TOML.parse(fs.readFileSync(path.join(home, "config.toml"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const providers = config.model_providers || {};
  for (const provider of Object.values(providers)) {
    provider.stream_max_retries = 2;
    // Custom providers also need this gate to expose Codex's native web tool.
    provider.supports_standalone_web_search = true;
  }
  return Object.keys(providers).length ? ['-c', `model_providers=${TOML.stringify.value(providers)}`] : [];
};

export const modelProviderNoProxyHosts = (home) => {
  let config;
  try { config = TOML.parse(fs.readFileSync(path.join(home, "config.toml"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  return [...new Set(Object.values(config.model_providers || {}).flatMap((provider) => {
    try {
      const url = new URL(provider.base_url);
      return url.protocol === "https:" ? [url.hostname] : [];
    } catch { return []; }
  }))];
};

const versionParts = (version) => {
  const match = version.match(/(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?/);
  if (!match) return null;
  return {
    core: match.slice(1, 4).map(Number),
    prerelease: match[4]?.split(".") || [],
  };
};

const compareVersions = (left, right) => {
  const a = versionParts(left);
  const b = versionParts(right);
  if (!a || !b) return 0;
  for (let index = 0; index < a.core.length; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] - b.core[index];
  }
  if (!a.prerelease.length || !b.prerelease.length) return b.prerelease.length - a.prerelease.length;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    if (a.prerelease[index] === undefined) return -1;
    if (b.prerelease[index] === undefined) return 1;
    const aNumber = Number(a.prerelease[index]);
    const bNumber = Number(b.prerelease[index]);
    const comparison = Number.isNaN(aNumber) || Number.isNaN(bNumber)
      ? a.prerelease[index].localeCompare(b.prerelease[index])
      : aNumber - bNumber;
    if (comparison) return comparison;
  }
  return 0;
};

const commandFor = (entrypoint) => path.extname(entrypoint).toLowerCase() === ".js"
  ? { command: process.execPath, prefixArgs: [entrypoint] }
  : { command: entrypoint, prefixArgs: [] };

const inspectCandidate = (entrypoint) => {
  if (!entrypoint || !fs.existsSync(entrypoint)) return null;
  const launch = commandFor(entrypoint);
  const result = spawnSync(launch.command, [...launch.prefixArgs, "--version"], {
    encoding: "utf8",
    timeout: 5000,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return null;
  const version = `${result.stdout || ""} ${result.stderr || ""}`.trim();
  if (!versionParts(version)) return null;
  return { ...launch, entrypoint, version };
};

const desktopCandidates = () => {
  const localAppData = process.env.LOCALAPPDATA
    || path.join(process.env.USERPROFILE || "", "AppData", "Local");
  const binRoot = path.join(localAppData, "OpenAI", "Codex", "bin");
  const candidates = [path.join(binRoot, "codex.exe")];
  try {
    for (const entry of fs.readdirSync(binRoot, { withFileTypes: true })) {
      if (entry.isDirectory()) candidates.push(path.join(binRoot, entry.name, "codex.exe"));
    }
  } catch {}
  return candidates;
};

const macOSAppCandidates = () => {
  if (process.platform !== "darwin") return [];
  const resourcePaths = [
    ["Contents", "Resources", "codex"],
    ["Contents", "Resources", "codex-cli", "CodexCLI.app", "Contents", "MacOS", "codex"],
  ];
  const candidates = ["/Applications", path.join(os.homedir(), "Applications")].flatMap((applicationsRoot) =>
    ["ChatGPT.app", "Codex.app"].flatMap((app) => resourcePaths.map((parts) => path.join(applicationsRoot, app, ...parts))));
  if (process.arch === "arm64" && process.env.NEGUS_INSTALL_ROOT) {
    candidates.push(path.join(process.env.NEGUS_INSTALL_ROOT, "runtime/codex-cli/0.177.3/package/vendor/aarch64-apple-darwin/bin/codex"));
  }
  return candidates;
};

const commandOnPath = () => {
  const command = process.platform === "win32" ? "where.exe" : "which";
  const result = spawnSync(command, ["codex"], { encoding: "utf8", timeout: 5000, windowsHide: true });
  if (result.error || result.status !== 0) return null;
  return String(result.stdout || "").split(/\r?\n/u).map((value) => value.trim()).find(Boolean) || null;
};

export const resolveCodexCommand = () => {
  const override = process.env.CODEX_APP_SERVER_BIN?.trim();
  if (override) {
    const selected = inspectCandidate(path.resolve(override));
    if (!selected) throw new Error(`CODEX_APP_SERVER_BIN is not a runnable Codex CLI: ${override}`);
    return selected;
  }

  const desktop = desktopCandidates()
    .map(inspectCandidate)
    .filter(Boolean)
    .sort((left, right) => compareVersions(right.version, left.version));
  if (desktop.length) return desktop[0];

  const macOSApp = macOSAppCandidates()
    .map(inspectCandidate)
    .filter(Boolean)
    .sort((left, right) => compareVersions(right.version, left.version));
  if (macOSApp.length) return macOSApp[0];

  const appData = process.env.APPDATA
    || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");
  const globalNpm = inspectCandidate(path.join(
    appData, "npm", "node_modules", "@openai", "codex", "bin", "codex.js",
  ));
  if (globalNpm) return globalNpm;

  const pathCommand = commandOnPath();
  const pathCandidate = pathCommand && inspectCandidate(pathCommand);
  if (pathCandidate) return pathCandidate;

  throw new Error("No runnable Codex app-server runtime was found.");
};

const sensitiveEnvironmentName = /(credential|password|secret|token|(?:^|_)key(?:_|$))/iu;

export const buildAppServerEnvironment = ({
  baseEnvironment = process.env,
  environment = {},
  codexHome = "",
  sanitizeEnvironment = false,
} = {}) => {
  const next = {};
  for (const [name, value] of Object.entries(baseEnvironment || {})) {
    if (value === undefined || (sanitizeEnvironment && sensitiveEnvironmentName.test(name))) continue;
    next[name] = value;
  }
  for (const [name, value] of Object.entries(environment || {})) {
    if (value === undefined || value === null) delete next[name];
    else next[name] = String(value);
  }
  if (codexHome) next.CODEX_HOME = path.resolve(codexHome);
  Object.assign(next, githubEnvironment(next));
  return next;
};

export const createAppServerClient = ({
  requestTimeoutMs = 15000,
  codexHome = "",
  environment = {},
  sanitizeEnvironment = false,
  label = "",
  workingDirectory = process.cwd(),
} = {}) => {
  let closed = false;
  let child;
  let nextId = 1;
  let initializePromise;
  let restartPromise;
  let probeFailures = 0;
  const pending = new Map();
  const pendingUserInputs = new Map();
  const listeners = new Set();
  const healthListeners = new Set();
  const stderrLines = [];

  const promptContext = conversationContext(process.env.NEGUS_INSTALL_ROOT || workingDirectory);
  const emit = (message) => {
    if (message.method === "thread/compacted" || (message.method === "item/completed" && message.params?.item?.type === "contextCompaction")) {
      if (message.params?.threadId) promptContext.reset(message.params.threadId);
    }
    for (const listener of listeners) {
      try { listener(message); } catch {}
    }
  };

  const emitHealth = (value) => {
    for (const listener of healthListeners) {
      try { listener(value); } catch {}
    }
  };

  const writeMessage = (message) => {
    if (!child?.stdin?.writable) throw new Error("Codex app-server input is unavailable");
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };

  const automaticResponse = (message) => {
    const params = message.params || {};
    if (message.method === "item/commandExecution/requestApproval"
      || message.method === "item/fileChange/requestApproval"
      || message.method === "execCommandApproval"
      || message.method === "applyPatchApproval") {
      return { decision: "accept" };
    }
    if (message.method === "item/permissions/requestApproval") {
      return { permissions: params.permissions || {}, scope: "session" };
    }
    return {};
  };

  const rejectPending = (reason) => {
    for (const request of pending.values()) request.reject(reason);
    pending.clear();
  };

  const start = () => {
    if (closed) throw new Error("Codex app-server client closed");
    if (child && !child.killed) return;
    const selected = resolveCodexCommand();
    const logPrefix = label ? `[app-server-client:${label}]` : "[app-server-client]";
    console.log(`${logPrefix} using ${selected.entrypoint} (${selected.version})`);
    const effectiveHome = codexHome || environment.CODEX_HOME || process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
    const noProxy = [...new Set([
      environment.NO_PROXY, environment.no_proxy, process.env.NO_PROXY, process.env.no_proxy,
      ...modelProviderNoProxyHosts(effectiveHome),
    ].filter(Boolean).flatMap((value) => String(value).split(",")).map((value) => value.trim()).filter(Boolean))].join(",");
    const spawned = spawn(selected.command, [...selected.prefixArgs, "app-server", "-c", 'web_search="live"', ...streamRetryArguments(effectiveHome), ...sharedModelCatalogArguments(), ...imageMcpArguments(), ...computerMcpArguments(), ...nativeComputerMcpArguments(), ...cloudflareMcpArguments()], {
      cwd: workingDirectory,
      env: buildAppServerEnvironment({
        environment: noProxy ? { ...environment, NO_PROXY: noProxy, no_proxy: noProxy } : environment,
        codexHome,
        sanitizeEnvironment,
      }),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    child = spawned;
    const readLines = createProtocolLineReader();
    spawned.stdout.setEncoding("utf8");
    spawned.stderr.setEncoding("utf8");
    spawned.stderr.on("data", (chunk) => {
      stderrLines.push(...String(chunk).split(/\r?\n/u).filter(Boolean));
      if (stderrLines.length > 200) stderrLines.splice(0, stderrLines.length - 200);
    });
    spawned.stdout.on("data", (chunk) => {
      for (const line of readLines(chunk)) {
        if (!line) continue;
        try {
          const message = JSON.parse(line);
          if (message.method && message.id !== undefined) {
            if (message.method === "item/tool/requestUserInput") {
              pendingUserInputs.set(String(message.id), message);
              emit(message);
              continue;
            }
            emit(message);
            writeMessage({ id: message.id, result: automaticResponse(message) });
            continue;
          }
          if (message.method) {
            emit(message);
            continue;
          }
          const request = pending.get(message.id);
          if (!request) continue;
          clearTimeout(request.timer);
          pending.delete(message.id);
          if (message.error) request.reject(Object.assign(new Error(message.error.message || JSON.stringify(message.error)), { data: message.error.data }));
          else request.resolve(message.result);
        } catch (error) {
          console.warn(`[app-server-client] ignored malformed message: ${error.message}`);
        }
      }
    });
    spawned.once("error", (error) => {
      rejectPending(error);
      if (child === spawned) child = undefined;
    });
    spawned.once("exit", (code) => {
      const tail = stderrLines.slice(-20).join("\n");
      const error = new Error(`Codex app-server exited with code ${code ?? "unknown"}${tail ? `: ${tail}` : ""}`);
      rejectPending(error);
      pendingUserInputs.clear();
      // A deliberate restart or close has already replaced `child`; only an
      // exit nobody asked for is reported, because every turn it was running
      // is lost and nothing else will ever announce that.
      if (child !== spawned) return;
      child = undefined;
      initializePromise = undefined;
      emitHealth({ phase: "exited", error });
    });
  };

  const requestRaw = (method, params = {}, timeoutMs = requestTimeoutMs, runningChild) => {
    if (runningChild) {
      if (child !== runningChild || child.killed || child.exitCode !== null || restartPromise) {
        throw new Error("Codex app-server instance changed");
      }
    } else start();
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Codex app-server request timed out: ${method}`));
      }, timeoutMs);
      timer.unref?.();
      pending.set(id, { resolve, reject, timer });
      try { writeMessage({ method, id, params }); }
      catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  };

  const initialize = () => {
    initializePromise ||= requestRaw("initialize", {
      clientInfo: { name: "negus", title: "negus", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    }).then((result) => {
      writeMessage({ method: "initialized", params: {} });
      return result;
    }).catch((error) => {
      initializePromise = undefined;
      throw error;
    });
    return initializePromise;
  };

  const neutralThreads = new Set();
  const request = async (method, params = {}, options = {}) => {
    if (restartPromise) await restartPromise;
    await initialize();
    return promptContext.send(method, params, (method, params) => requestWithNeutralIdentity(method, params,
      (method, params) => requestRaw(method, executionParams(method, params), options.timeoutMs), neutralThreads));
  };

  // Query only the process already attached to this client. A read must not
  // start a replacement process (or trip the recovery path used by probe).
  const listLoadedThreadIds = async () => {
    const runningChild = child, initialized = initializePromise;
    if (!runningChild || !initialized || restartPromise) return [];
    await initialized;
    const ids = [];
    const seen = new Set();
    let cursor = null;
    do {
      const page = await requestRaw("thread/loaded/list", cursor ? { cursor } : {}, 2000, runningChild);
      if (!Array.isArray(page?.data) || child !== runningChild || restartPromise) return [];
      ids.push(...page.data.filter(id => typeof id === "string" && id));
      cursor = page.nextCursor;
      if (cursor && (typeof cursor !== "string" || seen.has(cursor))) return [];
      if (cursor) seen.add(cursor);
    } while (cursor);
    return ids;
  };

  const restart = (reason = "health check failed", threadId = "") => {
    if (restartPromise) return restartPromise;
    restartPromise = (async () => {
      emitHealth({ phase: "recovering", reason, threadId });
      const previous = child;
      child = undefined;
      initializePromise = undefined;
      neutralThreads.clear();
      rejectPending(new Error(`Codex app-server restarting: ${reason}`));
      pendingUserInputs.clear();
      previous?.kill();
      if (previous) {
        await Promise.race([
          new Promise((resolve) => previous.once("exit", resolve)),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      await initialize();
      probeFailures = 0;
      emitHealth({ phase: "recovered", reason, threadId });
    })().catch((error) => {
      emitHealth({ phase: "failed", reason, threadId, error });
      throw error;
    }).finally(() => { restartPromise = undefined; });
    return restartPromise;
  };

  const probe = async (method, params = {}, { timeoutMs = 5000, threadId = "" } = {}) => {
    try {
      const result = await request(method, params, { timeoutMs });
      probeFailures = 0;
      emitHealth({ phase: "healthy", threadId });
      return result;
    } catch (error) {
      probeFailures += 1;
      emitHealth({ phase: probeFailures >= 2 ? "recovering" : "checking", threadId, error });
      if (probeFailures >= 2) await restart("two consecutive health checks failed", threadId);
      throw error;
    }
  };

  const close = () => {
    closed = true;
    rejectPending(new Error("Codex app-server client closed"));
    pendingUserInputs.clear();
    child?.kill();
    child = undefined;
    initializePromise = undefined;
    healthListeners.clear();
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const subscribeHealth = (listener) => {
    healthListeners.add(listener);
    return () => healthListeners.delete(listener);
  };

  const getPendingUserInput = (threadId) => {
    const requestedThreadId = String(threadId || "");
    const requests = [...pendingUserInputs.values()].filter((message) => (
      String(message.params?.threadId || "") === requestedThreadId
    ));
    return requests.at(-1) || null;
  };

  const respondToUserInput = (threadId, requestId, answers) => {
    const key = String(requestId ?? "");
    const message = pendingUserInputs.get(key);
    if (!message || String(message.params?.threadId || "") !== String(threadId || "")) {
      const error = new Error("该互动请求已结束或不存在");
      error.statusCode = 409;
      throw error;
    }
    writeMessage({ id: message.id, result: { answers } });
    pendingUserInputs.delete(key);
    return message;
  };

  return {
    request, probe, restart, subscribe, subscribeHealth, listLoadedThreadIds,
    getPendingUserInput, respondToUserInput, close,
  };
};
