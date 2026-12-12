import { nativePages } from './native-pages.mjs';
import TOML from '@iarna/toml';
import { readProviderModels } from "./provider-model-catalog.mjs";
import { withVerifiedReasoning } from './model-capabilities.mjs';
import { readCurrentApiConfiguration } from "./current-api-configuration.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import os from 'node:os';
import { spawnSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createHash } from 'node:crypto';
import { createAppServerClient } from "./app-server-client.mjs";
import { createCcSwitchConfigService } from "./cc-switch-config-service.mjs";
import { createModelExecutionRecords, modelFailure } from "./model-execution-records.mjs";
import { projectEvents } from "./external-assistant/project-events.mjs";
import { readRolloutHead } from "./rollout-file.mjs";

export const CURRENT_MODEL_PROVIDER_ID = "current";
export const GROK_MODEL_PROVIDER_ID = "fusheng-grok";
export const GROK_MODEL_ID = "grok-4.6";
const SHARED_CONFIG_CACHE_MS = 15_000;

const providerIdPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/u;
const sharedProviderIdPattern = /^ccswitch_[\p{L}\p{N}_-]+$/u;
const validProviderId = (id) => id.length <= 80 && (providerIdPattern.test(id) || sharedProviderIdPattern.test(id));
const helperScript = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "model-provider-credential.ps1",
);

const statusError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const clean = (value, maxLength = 400) => String(value || "").trim().slice(0, maxLength);
const tomlString = (value) => JSON.stringify(String(value));
const tomlStringArray = (values) => `[${values.map(tomlString).join(", ")}]`;

const normalizeProvider = (value) => {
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

const requireProviderId = (providerId) => {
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
    await fs.mkdir(credentialRoot, { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    try {
      await fs.writeFile(temporary, `${encrypted}\n`, { encoding: "utf8", mode: 0o600 });
      await fs.rename(temporary, file);
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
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

const ensureCodexHome = async ({ runtimeRoot, provider, credentialStore, credentialHelper, projectRoot, sharedConfig }) => {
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
  if (current !== config) {
    await fs.mkdir(codexHome, { recursive: true });
    const temporary = `${configFile}.${process.pid}.tmp`;
    await fs.writeFile(temporary, config, "utf8");
    await fs.rename(temporary, configFile);
  }
  return codexHome;
};

export const createModelProviderService = ({
  projectRoot,
  defaultClient,
  defaultCodexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  providers = defaultModelProviders(),
  runtimeRoot = path.join(projectRoot, "runtime", "model-providers"),
  credentialRoot = path.join(projectRoot, "runtime", "model-provider-credentials"),
  credentialHelper = helperScript,
  credentialStore = createModelProviderCredentialStore({ root: credentialRoot, credentialHelper }),
  createClient = createAppServerClient,
  sharedConfig = createCcSwitchConfigService(),
  fetchModels = globalThis.fetch,
  syncModelCatalog,
  fetchResponse = globalThis.fetch,
  currentApiConfiguration = readCurrentApiConfiguration,
  executionRecords = createModelExecutionRecords(path.join(projectRoot, 'runtime', 'model-execution.sqlite')),
} = {}) => {
  if (!projectRoot) throw new Error("Project root is required for model provider routing.");
  const providerMap = new Map(providers.filter(provider => provider.id !== CURRENT_MODEL_PROVIDER_ID).map(normalizeProvider).map((provider) => [provider.id, provider]));
  // Historic threads may belong to the host client, which is not a selectable configuration.
  const currentProvider = normalizeProvider({ id: CURRENT_MODEL_PROVIDER_ID, mode: "current" });
  const nativeConfiguration = Promise.resolve().then(currentApiConfiguration).catch(() => null);
  const events = projectEvents(projectRoot);
  const modelEvents = { events, record: (change, state) => events.append(change.project,
    { actor: change.actor, callId: change.callId, objectId: change.threadId, tool: 'conversation_model_set', state, modelChange: change }) };
  const clientPromises = new Map();
  const removing = new Set();
  const activeUses = new Map();
  const assertAvailable = id => {
    if (removing.has(id) || (id !== CURRENT_MODEL_PROVIDER_ID && !providerMap.has(id))) throw statusError("配置正在删除或已不存在", 409);
  };
  const withProviderUse = async (id, run) => {
    assertAvailable(id);
    activeUses.set(id, (activeUses.get(id) || 0) + 1);
    try { return await run(); }
    finally {
      const remaining = activeUses.get(id) - 1;
      if (remaining) activeUses.set(id, remaining);
      else activeUses.delete(id);
    }
  };
  const usesDefaultHome = id => Boolean(defaultClient) &&
    path.resolve(runtimeRoot, id, 'codex-home') === path.resolve(defaultCodexHome);
  const isInUse = id => activeUses.has(id) || clientPromises.has(id)
    || id.startsWith('ccswitch_') && usesDefaultHome(id);
  const ownedClients = new Map();
  const searchClients = new Map();
  const closeSearch = id => {
    const entry = searchClients.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.client.close();
    searchClients.delete(id);
  };
  let refreshing = null;
  let sharedConfigRefreshedAt = 0;
  let sharedDeletionRevision = 0;
  const fingerprints = new Map();
  const catalogFile = path.join(runtimeRoot, 'model-catalog.json');
  let catalogs = {};
  const catalogReady = fs.readFile(catalogFile, 'utf8').then((text) => { catalogs = JSON.parse(text); }).catch(() => {});
  let sharedBillingAliases = new Map();
  let billingAccounts = new Map();
  const billingAccountId = (baseUrl, key) => 'account:' + createHash('sha256')
    .update(JSON.stringify([baseUrl.replace(/\/$/u, ''), key])).digest('hex');
  const billingChannelId = id => {
    const actual = id === 'current' ? [...providerMap.keys()].find(usesDefaultHome) || id : id;
    return sharedBillingAliases.get(actual) || actual;
  };
  const channelContext = id => {
    const channel = billingChannelId(id);
    const account = billingAccounts.get(id) || billingAccounts.get(channel);
    const unavailable = executionRecords.disabled(id, account) || executionRecords.disabled(channel);
    return { billingChannelId: channel, available: !unavailable,
      ...(account ? { billingAccountId: account } : {}),
      ...(unavailable ? { reason: '所选计费渠道因余额不足已停用', since: unavailable.at } : {}) };
  };
  const channelAvailability = id => {
    const { billingAccountId: _internal, ...status } = channelContext(id);
    return status;
  };
  const assertChannelAvailable = id => {
    const status = channelContext(id);
    if (!status.available) throw Object.assign(statusError(status.reason + '，请选择其他渠道', 409),
      { code: 'MODEL_CHANNEL_BALANCE', publicWorkError: true });
    return status;
  };
  const applyCatalog = (provider) => {
    const cached = catalogs?.[provider.id];
    if (cached?.baseUrl !== provider.baseUrl || !Array.isArray(cached.models)) return;
    const previous = new Map(provider.models.map((model) => [model.model, model]));
    // A completed supplier read is authoritative: keep local capability
    // metadata for surviving models, but never append removed presets.
    provider.models = cached.models.map((model) => ({ ...previous.get(model.model), ...model }));
  };
  const refreshShared = ({ force = false } = {}) => {
    if (!force && sharedConfigRefreshedAt && Date.now() - sharedConfigRefreshedAt < SHARED_CONFIG_CACHE_MS) return Promise.resolve();
    if (!refreshing) refreshing = (async () => {
      await catalogReady;
      const revision = sharedDeletionRevision;
      const entries = await sharedConfig.runtimeProviders({ force });
      const native = await nativeConfiguration;
      if (revision !== sharedDeletionRevision) return;
      const aliases = new Map(), billing = new Map(), accounts = new Map(billingAccounts);
      for (const entry of [...entries].sort((a,b)=>a.id.localeCompare(b.id))) {
        if (!entry.baseUrl || !entry.key) continue;
        if (!clientPromises.has(entry.id) || !accounts.has(entry.id))
          accounts.set(entry.id, billingAccountId(entry.baseUrl, entry.key));
        const group = accounts.get(entry.id);
        if (!billing.has(group)) billing.set(group, entry.id);
        aliases.set(entry.id, billing.get(group));
      }
      if (native?.baseUrl && native.key) accounts.set('current', billingAccountId(native.baseUrl, native.key));
      billingAccounts = accounts;
      sharedBillingAliases = aliases;
      for (const entry of entries) {
        // Running clients retain their configuration until the service is safely restarted.
        if (removing.has(entry.id)) continue;
        if (clientPromises.has(entry.id)) {
          const live = providerMap.get(entry.id);
          if (live && live.defaultModel !== entry.defaultModel && live.baseUrl === entry.baseUrl
            && accounts.get(entry.id) === billingAccountId(entry.baseUrl, entry.key)) {
            const next = normalizeProvider(entry);
            // Without a supplier catalog, keep the models already used by this client.
            const models = [...live.models, ...next.models.filter(m => !live.models.some(old => old.model === m.model))];
            providerMap.set(entry.id, { ...live, defaultModel: next.defaultModel, models });
          }
          continue;
        }
        const fingerprint = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
        if (fingerprints.get(entry.id) === fingerprint) continue;
        // Shared providers read the authoritative DB through command auth; no DPAPI copy.
        providerMap.set(entry.id, normalizeProvider(entry));
        fingerprints.set(entry.id, fingerprint);
      }
      const known = new Set(entries.map((entry) => entry.id));
      for (const id of providerMap.keys()) {
        if (id.startsWith('ccswitch_') && !known.has(id) && !clientPromises.has(id)) { providerMap.delete(id); fingerprints.delete(id); }
      }
      for (const provider of providerMap.values()) applyCatalog(provider);
      sharedConfigRefreshedAt = Date.now();
    })().finally(() => { refreshing = null; });
    return refreshing;
  };

  const catalogRequests = new Map();
  let catalogWrite = Promise.resolve();
  const refreshProviderModels = async (providerId) => {
    const id = requireProviderId(providerId);
    if (id === CURRENT_MODEL_PROVIDER_ID) throw statusError("请选择已有配置", 400);
    if (id.startsWith("ccswitch_")) await refreshShared({ force: true });
    else await catalogReady;
    if (catalogRequests.has(id)) return catalogRequests.get(id);
    const request = withProviderUse(id, async () => {
      const provider = providerMap.get(id);
      if (!provider) throw statusError("配置不存在，请刷新配置列表", 404);
      const baseUrl = provider.baseUrl;
      const sourceFor = async () => {
        if (id.startsWith("ccswitch_") && sharedConfig.readCatalogConfig) return sharedConfig.readCatalogConfig(id);
        const key = id.startsWith("ccswitch_") ? await sharedConfig.readCredential(id) : await credentialStore.read(id);
        return { key, baseUrl };
      };
      const { key: credential, baseUrl: configuredUrl, version } = await sourceFor();
      if (configuredUrl?.replace(/\/$/, "") !== baseUrl.replace(/\/$/, "")) {
        throw statusError("配置已变更，请重新刷新", 409);
      }
      let modelIds;
      try {
        const url = new URL(`${baseUrl.replace(/\/$/, "")}/models`);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error("地址必须使用 HTTPS");
        const response = await fetchModels(url, { headers: { Authorization: `Bearer ${credential}` }, redirect: "error", signal: AbortSignal.timeout(10000) });
        modelIds = await readProviderModels(response);
      } catch (error) {
        throw error.statusCode ? error : statusError(error.name === "TimeoutError"
          ? "配置模型目录读取超时，请重试" : "配置模型目录读取失败，请检查地址和网络", 502);
      }
      const ids = modelIds.filter(model => id !== GROK_MODEL_PROVIDER_ID || /^grok-/i.test(model));
      if (syncModelCatalog && ids.some(id => id.startsWith('gpt-'))) {
        try { await syncModelCatalog(ids); }
        catch (error) { console.warn('Negus 模型能力目录同步失败，保留原能力目录', error.code || error.name); }
      }
      const models = ids.map(model => provider.models.find(entry => entry.model === model) || {
        id: model, model, displayName: model, description: provider.displayName, isDefault: false,
        supportedReasoningEfforts: [], experimental: false,
      });
      const write = catalogWrite.catch(() => {}).then(async () => {
        const latest = await sourceFor();
        if (providerMap.get(id)?.baseUrl !== baseUrl || latest.key !== credential || latest.version !== version) {
          throw statusError("配置在刷新期间已变更，请重新刷新", 409);
        }
        const next = { ...catalogs, [id]: { baseUrl, models } };
        await fs.mkdir(runtimeRoot, { recursive: true });
        const temporary = `${catalogFile}.tmp`;
        await fs.writeFile(temporary, JSON.stringify(next), "utf8");
        await fs.rename(temporary, catalogFile);
        catalogs = next;
        applyCatalog(providerMap.get(id));
      });
      catalogWrite = write;
      await write;
      return { count: ids.length, version };
    });
    catalogRequests.set(id, request);
    try { return await request; }
    finally { catalogRequests.delete(id); }
  };

  const modelOwner = (model) => {
    const modelId = clean(model, 120);
    return [...providerMap.values()].find((provider) => (
      provider.mode === "isolated" && !provider.id.startsWith('ccswitch_') && provider.models.some((entry) => entry.model === modelId)
    )) || currentProvider;
  };

  const resolveRoute = ({ model = "", modelProviderId = "", allowRetired = false } = {}) => {
    const parts = String(model).split('::');
    const requestedModel = clean(parts.length === 2 ? parts[1] : model, 120);
    const requestedProviderId = modelProviderId ? requireProviderId(modelProviderId) : parts.length === 2 ? requireProviderId(parts[0]) : "";
    const requestedProvider = requestedProviderId === CURRENT_MODEL_PROVIDER_ID ? currentProvider : providerMap.get(requestedProviderId);
    if (requestedProviderId && !requestedProvider) throw statusError("Model provider is not registered.", 400);
    const inferred = modelOwner(requestedModel);
    const provider = requestedProvider || inferred;
    if (!provider) throw statusError("Model provider is not registered.", 400);
    const currentCatalog = catalogs[provider.id];
    const activeCatalog = currentCatalog?.baseUrl === provider.baseUrl ? currentCatalog : null;
    // A channel-only conversation must not silently start on a different model.
    const modelId = requestedModel || (requestedProviderId && provider.id.startsWith('ccswitch_') && provider.defaultModel)
      || (provider.models.some(entry => entry.model === provider.defaultModel) ? provider.defaultModel : provider.models[0]?.model) || "";
    if (!allowRetired && modelId && activeCatalog?.baseUrl === provider.baseUrl && !provider.models.some(entry => entry.model === modelId)) {
      throw statusError(`模型 ${modelId} 已不在此配置目录，请换一个模型`, 400);
    }
    if (!allowRetired && provider.mode !== 'current' && modelId && !provider.models.some((entry) => entry.model === modelId)) {
      throw statusError(`Model ${modelId || "(default)"} does not belong to provider ${provider.id}.`, 400);
    }
    return { modelProviderId: provider.id, model: modelId, provider };
  };

  const isProviderConfigured = async (providerId) => {
    const provider = providerMap.get(requireProviderId(providerId));
    if (!provider) return providerId === CURRENT_MODEL_PROVIDER_ID;
    if (provider.id.startsWith('ccswitch_')) {
      try { await sharedConfig.readCredential(provider.id); return true; } catch { return false; }
    }
    return credentialStore.isConfigured(provider.id);
  };

  const listModels = async (currentModels = []) => {
    await refreshShared().catch(() => {});
    const nativeByModel = new Map((Array.isArray(currentModels) ? currentModels : []).map(entry => [entry.model, entry]));
    const external = [];
    for (const provider of providerMap.values()) {
      const available = channelAvailability(provider.id).available && await isProviderConfigured(provider.id);
      external.push(...provider.models.map((storedModel) => {
        const nativeEfforts = /^gpt-/u.test(storedModel.model)
          ? nativeByModel.get(storedModel.model)?.supportedReasoningEfforts : null;
        const model = withVerifiedReasoning({ ...storedModel,
          supportedReasoningEfforts: storedModel.supportedReasoningEfforts?.length ? storedModel.supportedReasoningEfforts : nativeEfforts || [],
        });
        return {
          ...model,
        ...(provider.id.startsWith('ccswitch_') ? { isDefault: model.model === provider.defaultModel, id: `${provider.id}::${model.model}`, model: `${provider.id}::${model.model}`, displayName: `${provider.displayName} · ${model.model}` } : {}),
        modelProviderId: provider.id,
        providerDisplayName: provider.displayName,
        available,
        };
      }));
    }
    return external;
  };

  const getClient = async (routeInput = {}) => {
    if (String(routeInput.modelProviderId || routeInput.model).startsWith('ccswitch_')) await refreshShared();
    const route = resolveRoute({ ...routeInput, allowRetired: true });
    if (route.provider.mode === "current") {
      if (!defaultClient) throw statusError("Current Codex provider is unavailable.", 503);
      return defaultClient;
    }
    return withProviderUse(route.provider.id, async () => {
      if (!await isProviderConfigured(route.provider.id)) {
        throw statusError(`${route.provider.displayName} credential is not configured.`, 503);
      }
      // An inherited CODEX_HOME can make current an alias of an isolated provider.
      // Reuse its writer instead of starting two app-servers against the same home.
      if (usesDefaultHome(route.provider.id)) {
        return defaultClient;
      }
      if (!clientPromises.has(route.provider.id)) {
        const promise = ensureCodexHome({
          runtimeRoot,
          provider: route.provider.defaultModel ? route.provider : { ...route.provider, defaultModel: route.model || route.provider.models[0]?.model },
          credentialStore,
          credentialHelper,
          projectRoot,
          sharedConfig,
        }).then((codexHome) => {
          const client = createClient({
            codexHome,
            label: route.provider.id,
            sanitizeEnvironment: true,
            workingDirectory: path.resolve(projectRoot),
          });
          ownedClients.set(route.provider.id, client);
          return client;
        }).catch((error) => {
          clientPromises.delete(route.provider.id);
          throw error;
        });
        clientPromises.set(route.provider.id, promise);
      }
      return clientPromises.get(route.provider.id);
    });
  };

  const complete = async (routeInput = {}, {
    instructions = '', input = '', maxOutputTokens = 320, textFormat = null, timeoutMs = 30000, origin,
  } = {}) => {
    if (String(routeInput.modelProviderId || routeInput.model).startsWith('ccswitch_')) await refreshShared();
    const route = resolveRoute(routeInput);
    let channel = assertChannelAvailable(route.modelProviderId);
    try { return await withProviderUse(route.provider.id, async () => {
      const provider = route.provider;
      const source = provider.id === CURRENT_MODEL_PROVIDER_ID ? await nativeConfiguration
        : provider.id.startsWith('ccswitch_') && sharedConfig.readCatalogConfig ? await sharedConfig.readCatalogConfig(provider.id)
        : { baseUrl: provider.baseUrl, key: provider.id.startsWith('ccswitch_')
          ? await sharedConfig.readCredential(provider.id) : await credentialStore.read(provider.id) };
      const baseUrl = String(source?.baseUrl || '').replace(/\/$/u, '');
      const credential = source?.key;
      if (!baseUrl || !credential) throw Object.assign(statusError('选定渠道缺少可用的 Responses API 配置', 503), { safeModelError: true });
      const account = billingAccountId(baseUrl, credential);
      channel = { ...assertChannelAvailable(route.modelProviderId), billingAccountId: account };
      if (executionRecords.disabled(route.modelProviderId, account)) {
        throw Object.assign(statusError('所选计费渠道因余额不足已停用，请选择其他渠道', 409), { code: 'MODEL_CHANNEL_BALANCE' });
      }
      const response = await fetchResponse(`${baseUrl}/responses`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: route.model,
          instructions,
          input,
          reasoning: routeInput.reasoningEffort ? { effort: routeInput.reasoningEffort } : undefined,
          max_output_tokens: maxOutputTokens,
          ...(textFormat ? { text: { format: textFormat } } : {}),
          store: false,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(statusError(payload?.error?.message || `选定渠道返回 HTTP ${response.status}`, 502),
        { httpStatus: response.status });
      const text = (payload.output || [])
        .flatMap(item => item?.content || [])
        .map(item => item?.text || '')
        .filter(Boolean)
        .join('\n')
        .trim();
      if (!text) throw Object.assign(statusError('选定渠道没有返回文本', 502), { safeModelError: true });
      return { text, modelProviderId: provider.id, model: route.model,
        reasoningEffort: routeInput.reasoningEffort || '' };
    }); } catch (error) {
      if (error.code === 'MODEL_CHANNEL_BALANCE' || error.statusCode === 409) throw error;
      executionRecords.fail({ ...origin, ...route, ...channel }, error);
      if (error.safeModelError) throw error;
      throw statusError(modelFailure(error).reason, error.statusCode || 502);
    }
  };

  const close = () => {
    for (const client of ownedClients.values()) client.close?.();
    for (const id of searchClients.keys()) closeSearch(id);
    ownedClients.clear();
    clientPromises.clear();
    executionRecords.close();
  };
  const prepareResumeFile = async (providerId, info, ancestors = new Set(), { threadId = "" } = {}) => {
    const home = providerId === CURRENT_MODEL_PROVIDER_ID
      ? defaultCodexHome
      : path.join(path.resolve(runtimeRoot), providerId, 'codex-home');
    const basename = path.basename(info.path);
    const date = /^rollout-(\d{4})-(\d{2})-(\d{2})T/u.exec(basename);
    if (!date || !path.isAbsolute(info.path)) throw new Error('原会话记录位置无效');
    const targetBasename = threadId
      ? basename.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu, threadId)
      : basename;
    const destination = path.join(home, 'sessions', date[1], date[2], date[3], targetBasename);
    const generated = [];
    const temporaryFiles = [];
    try {
      if (path.resolve(destination).toLowerCase() !== path.resolve(info.path).toLowerCase()) {
        if (ancestors.has(info.path)) throw new Error('对话来源记录存在循环，未切换配置');
        ancestors.add(info.path);
        const header = JSON.parse(await readRolloutHead(info.path));
        const parentId = header.type === 'session_meta' ? header.payload?.forked_from_id : null;
        if (parentId) {
          if (!/^[a-f0-9-]{36}$/i.test(parentId)) throw new Error('对话来源编号无效，未切换配置');
          let parent;
          for (const pattern of [`**/rollout-*-${parentId}.jsonl`, `**/rollout-*-${parentId}*.jsonl.zst`]) {
            if (parent) break;
            for await (const file of fs.glob(pattern, { cwd: path.resolve(path.dirname(info.path), '../../..') })) {
              parent = path.resolve(path.dirname(info.path), '../../..', file); break;
            }
          }
          if (!parent) throw new Error('找不到分支来源对话记录，未切换配置');
          const parentInfo = await prepareResumeFile(providerId, { ...info, path: parent }, ancestors);
          generated.push(...(parentInfo.generatedPaths || []));
        }
        const existed = await fs.access(destination).then(() => true).catch(() => false);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        // Preserve the complete native rollout and its thread ID, not a text summary/new conversation.
        const temporary = `${destination}.resume-${process.pid}`;
        temporaryFiles.push(temporary);
        await fs.copyFile(info.path, temporary);
        await fs.rename(temporary, destination);
        temporaryFiles.pop();
        if (!existed) generated.push(destination);
      }
      return { ...info, path: destination, ...(generated.length ? { generatedPaths: [...new Set(generated)] } : {}) };
    } catch (error) {
      await Promise.all(temporaryFiles.map(file => fs.rm(file, { force: true }).catch(() => {})));
      await Promise.all(generated.map(file => fs.rm(file, { force: true }).catch(() => {})));
      throw error;
    }
  };

  return {
    usesDefaultHome,
    channelAvailability,
    assertChannelAvailable,
    executionRecords,
    channelContext,
    modelEvents,
    removeSharedProvider: async (providerId, remove, { requireEmpty = false } = {}) => {
      if (removing.has(providerId) || isInUse(providerId)) {
        throw statusError("配置仍在使用或正在删除", 409);
      }
      if (requireEmpty && (catalogs[providerId]?.baseUrl !== providerMap.get(providerId)?.baseUrl
        || catalogs[providerId]?.models?.length !== 0)) {
        throw statusError("目录已变更，请重新刷新", 409);
      }
      removing.add(providerId);
      try {
        const result = await remove();
        sharedDeletionRevision++;
        sharedConfigRefreshedAt = 0;
        providerMap.delete(providerId);
        fingerprints.delete(providerId);
        return result;
      } finally { removing.delete(providerId); }
    },
    isInUse,
    providers: () => [...providerMap.values()].map((provider) => ({ ...provider })),
    resolveRoute,
    listModels,
    isProviderConfigured,
    getClient,
    async searchThreads(id, searchTerm, archived, signal) {
      if (!validProviderId(id)) throw statusError('无效的历史目录', 400);
      const existing = id === 'current' || usesDefaultHome(id) ? defaultClient : ownedClients.get(id);
      const codexHome = path.join(runtimeRoot, id, 'codex-home');
      if (!existing) await fs.access(codexHome);
      signal?.throwIfAborted();
      let entry;
      if (!existing) {
        entry = searchClients.get(id) || {
          client: createClient({ codexHome, workingDirectory: projectRoot, sanitizeEnvironment: true }), users: 0,
        };
        searchClients.set(id, entry);
        clearTimeout(entry.timer);
        entry.users++;
      }
      const client = existing || entry.client;
      try {
        const rows = await nativePages(client, 'thread/search', {
          searchTerm, archived, sourceKinds: [], includeAttachedThreads: true,
        }, signal);
        return rows.map(row => row.thread.id);
      } finally {
        if (entry && --entry.users === 0 && searchClients.get(id) === entry) {
          entry.timer = setTimeout(() => closeSearch(id), 15000);
          entry.timer.unref();
        }
      }
    },
    listLoadedThreadIds: async () => {
      const clients = new Set([defaultClient, ...ownedClients.values()]);
      const results = await Promise.allSettled([...clients].map(client => client?.listLoadedThreadIds?.() ?? []));
      return [...new Set(results.flatMap(result => result.status === "fulfilled" ? result.value : []))];
    },
    complete,
    credentials: credentialStore,
    sharedConfig,
    refreshShared,
    refreshProviderModels,
    prepareResumeFile,
    close,
  };
};
