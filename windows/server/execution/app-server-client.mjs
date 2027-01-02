import { createProgressWatch } from './progress-watch.mjs';
import { homeProvider, proxyFor, recordRoute } from '../models/provider-network.mjs';
import { noteNativeSource } from '../ops-latency/compaction.mjs';
import { nativeInput } from './input-questions.mjs';
import { conversationContext } from "../conversations/conversation-context.mjs";
import { executionParams, initializeTransport } from "./execution-policy.mjs";
import { resolveCodexCommand, buildAppServerEnvironment, providerSettings, modelProviderNoProxyHosts, streamRetryArguments } from "./codex-launch.mjs";
export { resolveCodexCommand, buildAppServerEnvironment, modelProviderNoProxyHosts, streamRetryArguments };
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { requestWithNeutralIdentity, sharedModelCatalogArguments } from '../models/model-catalog.mjs';

export async function resumeWithContinuity(params, send, neutralThreads, isThreadLoaded, report) {
  const id = params.threadId;
  let attempts = 0, loadedBefore = false;
  const result = await requestWithNeutralIdentity("thread/resume", params, async (method, actual) => {
    if (method === "thread/resume") {
      attempts += 1;
      if (attempts === 1 && actual.threadId === id && !actual.path && !actual.history && !actual.baseInstructions) {
        loadedBefore = await isThreadLoaded(id);
      }
    }
    return send(method, actual);
  }, neutralThreads);
  report(loadedBefore && attempts === 1 && await isThreadLoaded(id));
  return result;
}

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

export const createAppServerClient = ({
  requestTimeoutMs = 15000,
  codexHome = "",
  environment = {},
  sanitizeEnvironment = false,
  label = "",
  workingDirectory = process.cwd(),
} = {}) => {
  let closed = false;
  let networkId, launchedProxy;
  const activeTurns = new Set();
  let child;
  let nextId = 1;
  let initializePromise;
  let restartPromise;
  let probeFailures = 0;
  const pending = new Map();
  const watch = createProgressWatch({
    client:{request(method,params) {
      if (!child || closed || !activeTurns.has(params.expectedTurnId)) throw Error('轮次已结束');
      return requestRaw(method,params,requestTimeoutMs,child);
    }},
    requests:(thread,at)=>[...pending.values()].filter(r=>r.thread===thread)
      .map(r=>({method:r.method,waitMs:at-r.at})),
  });
  const pendingUserInputs = new Map();
  function clearInputs() {
    for (const message of pendingUserInputs.values()) message[nativeInput]?.cancel?.();
    pendingUserInputs.clear();
  }
  const listeners = new Set();
  const healthListeners = new Set();
  const stderrLines = [];

  const root = process.env.NEGUS_INSTALL_ROOT || workingDirectory;
  const promptContext = conversationContext(root);
  const emit = (message) => {
    promptContext.observe(message);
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
    watch.clear();
  };

  const start = catalogArgs => {
    if (closed) throw new Error("Codex app-server client closed");
    if (child && !child.killed) return;
    const selected = resolveCodexCommand();
    const logPrefix = label ? `[app-server-client:${label}]` : "[app-server-client]";
    console.log(`${logPrefix} using ${selected.entrypoint} (${selected.version})`);
    const effectiveHome = codexHome || environment.CODEX_HOME || process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
    const providers = providerSettings(effectiveHome);
    networkId = homeProvider(effectiveHome);
    launchedProxy = proxyFor(networkId);
    const useProxy = Boolean(launchedProxy);
    const noProxy = ['localhost','127.0.0.1','::1',...(useProxy ? [] : modelProviderNoProxyHosts(effectiveHome,providers))].join(',');
    const spawned = spawn(selected.command, [...selected.prefixArgs, "app-server", ...streamRetryArguments(effectiveHome, providers), ...catalogArgs], {
      cwd: workingDirectory,
      env: buildAppServerEnvironment({
        environment: {
          ...environment,
          ...(useProxy && { HTTPS_PROXY: launchedProxy, https_proxy: launchedProxy }),
          ...((noProxy || useProxy) && { NO_PROXY: noProxy, no_proxy: noProxy }),
        },
        codexHome,
        sanitizeEnvironment,
      }),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    child = spawned;
    promptContext.reset();
    const readLines = createProtocolLineReader();
    spawned.stdout.setEncoding("utf8");
    spawned.stderr.setEncoding("utf8");
    spawned.stderr.on("data", (chunk) => {
      stderrLines.push(...String(chunk).split(/\r?\n/u).filter(Boolean));
      if (stderrLines.length > 200) stderrLines.splice(0, stderrLines.length - 200);
    });
    // Pin this read to the emitting process. requestRaw with runningChild
    // never starts a client or enters probe's recovery path.
    const readLatestTurn = async threadId => {
      const current = () => child === spawned && !closed && !restartPromise && !spawned.killed && spawned.exitCode === null;
      if (!current()) return null;
      const page = await requestRaw("thread/turns/list", {
        threadId, limit: 1, sortDirection: "desc", itemsView: "notLoaded",
      }, 2000, spawned);
      return current() ? page?.data?.[0] : null;
    };
    spawned.stdout.on("data", (chunk) => {
      for (const line of readLines(chunk)) {
        if (!line) continue;
        try {
          const message = JSON.parse(line);
          if (message.method === 'turn/started') activeTurns.add(message.params.turn.id);
          if (message.method === 'turn/completed') {
            activeTurns.delete(message.params.turn.id);
            if (message.params.turn.status === 'completed') recordRoute(networkId,launchedProxy,true,'对话');
          }
          if (spawned === child && message.method) watch.observe(message);
          if (message?.method) noteNativeSource(message, effectiveHome, readLatestTurn);
          if (message.method && message.id !== undefined) {
            if (message.method === "item/tool/requestUserInput") {
              const key = String(message.id);
              const discard = () => {
                if (pendingUserInputs.get(key) === message) pendingUserInputs.delete(key);
              };
              message[nativeInput] = {
                discard,
                answer(answers) {
                  if (pendingUserInputs.get(key) !== message) throw new Error("该提问已结束");
                  return respondToUserInput(message.params.threadId, message.id, answers);
                },
              };
              pendingUserInputs.set(key, message);
              emit(message);
              continue;
            }
            if (message.method !== "mcpServer/elicitation/request") emit(message);
            writeMessage({ id: message.id, result: automaticResponse(message) });
            if (message.method === "mcpServer/elicitation/request")
              emit({ ...message, params:{ ...message.params, latencyAutomaticResponse:true } });
            continue;
          }
          if (message.method) {
            if (message.method === 'serverRequest/resolved') {
              const input = pendingUserInputs.get(String(message.params?.requestId));
              input?.[nativeInput]?.cancel?.();
              input?.[nativeInput]?.discard();
            }
            emit(message);
            continue;
          }
          const request = pending.get(message.id);
          if (!request) continue;
          clearTimeout(request.timer);
          pending.delete(message.id);
          if (message.error) {
            request.onNativeRejected?.();
            request.reject(Object.assign(new Error(message.error.message || JSON.stringify(message.error)), {
              data:message.error.data, nativeRejectedMethod:request.method,
            }));
          }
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
      if (child === spawned) clearInputs();
      // A deliberate restart or close has already replaced `child`; only an
      // exit nobody asked for is reported, because every turn it was running
      // is lost and nothing else will ever announce that.
      if (child !== spawned) return;
      promptContext.reset();
      child = undefined;
      initializePromise = undefined;
      emitHealth({ phase: "exited", error });
    });
  };

  const requestRaw = async (method, params = {}, timeoutMs = requestTimeoutMs, runningChild, onNativeRejected) => {
    if (runningChild) {
      if (child !== runningChild || child.killed || child.exitCode !== null || restartPromise) {
        throw new Error("Codex app-server instance changed");
      }
    } else if (!child || child.killed) start(await sharedModelCatalogArguments(root));
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Codex app-server request timed out: ${method}`));
      }, timeoutMs);
      timer.unref?.();
      pending.set(id, { thread:params.threadId, at:Date.now(), resolve, reject, timer, method, onNativeRejected });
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
    if (method === 'turn/interrupt') watch.stop(params.threadId,params.turnId);
    if (restartPromise) await restartPromise;
    await initializeTransport(initialize);
    return promptContext.send(method, params, (method, params, reportContinuity) => {
      const send = (method, params) => requestRaw(method, executionParams(method, params), options.timeoutMs, undefined, options.onNativeRejected);
      return reportContinuity
        ? resumeWithContinuity(params, send, neutralThreads, isThreadLoaded, reportContinuity)
        : requestWithNeutralIdentity(method, params, send, neutralThreads);
    });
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
  const isThreadLoaded = id => listLoadedThreadIds().then(ids => ids.includes(id), () => false);

  const restart = (reason = "health check failed", threadId = "") => {
    if (restartPromise) return restartPromise;
    restartPromise = (async () => {
      emitHealth({ phase: "recovering", reason, threadId });
      const previous = child;
      promptContext.reset();
      child = undefined;
      initializePromise = undefined;
      neutralThreads.clear();
      rejectPending(new Error(`Codex app-server restarting: ${reason}`));
      clearInputs();
      previous?.kill();
      if (previous) {
        await Promise.race([
          new Promise((resolve) => previous.once("exit", resolve)),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      await initializeTransport(initialize);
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
    clearInputs();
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
    async applyNetwork() {
      if (!child || launchedProxy === proxyFor(networkId)) return;
      if (activeTurns.size || pending.size) throw Object.assign(new Error('该配置仍有任务，请结束后再切换'),{statusCode:409});
      await restart('network changed');
    },
    request, probe, restart, subscribe, subscribeHealth, listLoadedThreadIds,
    getPendingUserInput, respondToUserInput, close,
  };
};
