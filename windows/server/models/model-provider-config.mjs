import { spawnSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import TOML from "@iarna/toml";
import { writeTextFileAtomic } from "../persistence/json-file.mjs";

export const CURRENT_MODEL_PROVIDER_ID = "current";
export const GROK_MODEL_PROVIDER_ID = "fusheng-grok";
export const GROK_MODEL_ID = "grok-4.6";

const providerIdPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/u;
const sharedProviderIdPattern = /^ccswitch_[\p{L}\p{N}_-]+$/u;
export const validProviderId = (id) => id.length <= 80 && (providerIdPattern.test(id) || sharedProviderIdPattern.test(id));
export const helperScript = path.resolve(import.meta.dirname, "../../scripts/model-provider-credential.ps1");

export const statusError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
export const clean = (value, maxLength = 400) => String(value || "").trim().slice(0, maxLength);
const tomlString = (value) => JSON.stringify(String(value));
const tomlStringArray = (values) => `[${values.map(tomlString).join(", ")}]`;

export const normalizeProvider = (value) => {
  const id = String(value?.id || "");
  if (!validProviderId(id)) throw new Error(`Invalid model provider id: ${id || "empty"}`);
  const mode = value?.mode === "current" ? "current" : "isolated";
  const models = (Array.isArray(value?.models) ? value.models : []).map((entry) => ({
    id: clean(entry?.id || entry?.model, 120),
    model: clean(entry?.model || entry?.id, 120),
    displayName: clean(entry?.displayName || entry?.model || entry?.id, 160),
    description: clean(entry?.description, 500),
    isDefault: Boolean(entry?.isDefault),
    supportedReasoningEfforts: Array.isArray(entry?.supportedReasoningEfforts)
      ? entry.supportedReasoningEfforts
      : [],
    experimental: Boolean(entry?.experimental),
  })).filter((entry) => entry.model);
  return {
    id,
    mode,
    displayName: clean(value?.displayName, 160) || id,
    baseUrl: clean(value?.baseUrl, 500),
    wireApi: clean(value?.wireApi, 40) || "responses",
    defaultModel: clean(value?.defaultModel, 120) || models[0]?.model || "",
    models,
  };
};

export const defaultModelProviders = () => [
  normalizeProvider({
    id: GROK_MODEL_PROVIDER_ID,
    displayName: "Fusheng Grok",
    baseUrl: "https://fushengyunsuan.cn/v1",
    wireApi: "responses",
    defaultModel: GROK_MODEL_ID,
    models: [{
      id: GROK_MODEL_ID,
      model: GROK_MODEL_ID,
      displayName: "Grok 4.6 (Test)",
      description: "Grok 4.6 through the configured Fusheng provider.",
      experimental: true,
    }, {
      id: "grok-4.5",
      model: "grok-4.5",
      displayName: "Grok 4.5",
      description: "Fusheng Grok",
      experimental: true,
    }],
  }),
];

export const requireProviderId = (providerId) => {
  const id = String(providerId || "");
  if (!validProviderId(id)) throw statusError("Invalid model provider id.", 400);
  return id;
};

export const protectCredentialWithDpapi = (secret, {
  credentialHelper = helperScript,
  powershell = "powershell.exe",
  spawn = spawnSync,
} = {}) => {
  const token = String(secret || "").trim();
  if (!token) throw statusError("Model provider credential cannot be empty.", 400);
  const result = spawn(powershell, [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy", "Bypass",
    "-File", path.resolve(credentialHelper),
    "-Mode", "protect",
  ], {
    input: token,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw statusError("Windows could not encrypt the model provider credential.", 500);
  }
  const encrypted = String(result.stdout || "").trim();
  if (!encrypted || !/^[A-Za-z0-9+/]+={0,2}$/u.test(encrypted)) {
    throw statusError("Windows returned an invalid encrypted credential.", 500);
  }
  return encrypted;
};

export const createModelProviderCredentialStore = ({
  root,
  credentialHelper = helperScript,
  protect = (secret) => protectCredentialWithDpapi(secret, { credentialHelper }),
} = {}) => {
  if (!root) throw new Error("Model provider credential root is required.");
  const credentialRoot = path.resolve(root);
  const credentialPath = (providerId) => path.join(credentialRoot, `${requireProviderId(providerId)}.dpapi`);

  const isConfigured = async (providerId) => {
    try {
      const stat = await fs.stat(credentialPath(providerId));
      return stat.isFile() && stat.size > 0;
    } catch {
      return false;
    }
  };

  const save = async (providerId, secret) => {
    const file = credentialPath(providerId);
    const encrypted = await protect(secret);
    await writeTextFileAtomic(file, encrypted + "\n", { mode: 0o600 });
    return { providerId: requireProviderId(providerId), file };
  };

  const read = async (providerId) => {
    try {
      const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
        "-File", credentialHelper, "-Mode", "read", "-CredentialFile", credentialPath(providerId)],
      { windowsHide: true, timeout: 5000, maxBuffer: 16384 });
      return stdout.trim();
    } catch { throw statusError("无法读取配置凭据", 503); }
  };
  return { credentialPath, isConfigured, save, read };
};

export const renderModelProviderConfig = ({
  provider,
  credentialFile,
  credentialHelper = helperScript,
  workingDirectory,
  credentialCommand,
}) => {
  const normalized = normalizeProvider(provider);
  if (normalized.mode !== "isolated" || !normalized.baseUrl || !normalized.defaultModel) {
    throw new Error(`Provider ${normalized.id} does not have an isolated runtime configuration.`);
  }
  const cwd = path.resolve(workingDirectory);
  const providerKey = /^[A-Za-z0-9_-]+$/u.test(normalized.id) ? normalized.id : tomlString(normalized.id);
  const args = [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy", "Bypass",
    "-File", path.resolve(credentialHelper),
    "-Mode", "read",
    "-CredentialFile", path.resolve(credentialFile),
  ];
  return [
    `model_provider = ${tomlString(normalized.id)}`,
    `model = ${tomlString(normalized.defaultModel)}`,
    "",
    `[model_providers.${providerKey}]`,
    `name = ${tomlString(normalized.displayName)}`,
    `base_url = ${tomlString(normalized.baseUrl)}`,
    `wire_api = ${tomlString(normalized.wireApi)}`,
    "stream_max_retries = 2",
    "",
    `[model_providers.${providerKey}.auth]`,
    `command = ${tomlString(credentialCommand?.command || "powershell.exe")}`,
    `args = ${tomlStringArray(credentialCommand?.args || args)}`,
    "timeout_ms = 5000",
    "refresh_interval_ms = 300000",
    `cwd = ${tomlString(cwd)}`,
    "",
  ].join("\n");
};

export const ensureCodexHome = async ({ runtimeRoot, provider, credentialStore, credentialHelper, projectRoot, sharedConfig }) => {
  const codexHome = path.join(path.resolve(runtimeRoot), provider.id, "codex-home");
  const configFile = path.join(codexHome, "config.toml");
  let config = renderModelProviderConfig({
    provider,
    credentialFile: provider.id.startsWith('ccswitch_') ? '' : credentialStore.credentialPath(provider.id),
    credentialHelper,
    workingDirectory: projectRoot,
    credentialCommand: provider.id.startsWith('ccswitch_') ? sharedConfig.credentialCommand(provider.id) : undefined,
  });
  let current = "";
  try { current = await fs.readFile(configFile, "utf8"); } catch {}
  if (current && current !== config) {
    const { skills, features } = TOML.parse(current);
    if (skills || features) config += '\n' + TOML.stringify({ ...(skills && { skills }), ...(features && { features }) });
  }
  if (current !== config) await writeTextFileAtomic(configFile, config);
  return codexHome;
};
