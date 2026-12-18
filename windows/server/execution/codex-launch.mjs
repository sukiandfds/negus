import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import TOML from "@iarna/toml";
import { githubEnvironment } from "../connections/github-runtime.mjs";

export function providerSettings(home) {
  try { return TOML.parse(fs.readFileSync(path.join(home, "config.toml"), "utf8")).model_providers || {}; }
  catch (error) { if (error.code === "ENOENT") return {}; throw error; }
}

export const streamRetryArguments = (home, providers = providerSettings(home)) => {
  for (const provider of Object.values(providers)) {
    provider.stream_max_retries = 2;
    // Custom providers also need this gate to expose Codex's native web tool.
    provider.supports_standalone_web_search = true;
  }
  return Object.keys(providers).length ? ['-c', `model_providers=${TOML.stringify.value(providers)}`] : [];
};

export const modelProviderNoProxyHosts = (home, providers = providerSettings(home)) => {
  return [...new Set(Object.values(providers).flatMap((provider) => {
    try {
      const url = new URL(provider.base_url);
      // OpenKodo's direct route stalls during TLS and uploads. Honor the system proxy when enabled.
      if (url.hostname === "api.openkodo.ai") return [];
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

  for (const candidates of [desktopCandidates, macOSAppCandidates]) {
    const installed = candidates().map(inspectCandidate).filter(Boolean);
    if (installed.length) return installed.sort((a, b) => compareVersions(b.version, a.version))[0];
  }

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
