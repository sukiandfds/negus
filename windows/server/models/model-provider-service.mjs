import { providerFetch } from '../models/provider-network.mjs';
import { readProviderReply, responseText } from "./provider-probe.mjs";
import { nativePages } from '../execution/native-pages.mjs';
import { fetchProviderModels } from "./provider-model-catalog.mjs";
import { withVerifiedReasoning } from './model-capabilities.mjs';
import { readCurrentApiConfiguration } from "./current-api-configuration.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import os from 'node:os';
import { writeTextFileAtomic } from "../persistence/json-file.mjs";
import { createHash } from 'node:crypto';
import { createAppServerClient } from "../execution/app-server-client.mjs";
import { createCcSwitchConfigService } from "./cc-switch-config-service.mjs";
import { createModelExecutionRecords, modelFailure } from "./model-execution-records.mjs";
import { projectEvents } from "../external-assistant/project-events.mjs";
import { prepareResumeFile } from "./provider-transfer.mjs";

import {
  CURRENT_MODEL_PROVIDER_ID, GROK_MODEL_PROVIDER_ID, defaultModelProviders, createModelProviderCredentialStore,
  helperScript, clean, statusError, validProviderId, normalizeProvider, requireProviderId, ensureCodexHome,
} from "./model-provider-config.mjs";
export {
  CURRENT_MODEL_PROVIDER_ID, GROK_MODEL_PROVIDER_ID, GROK_MODEL_ID, defaultModelProviders,
  protectCredentialWithDpapi, createModelProviderCredentialStore, renderModelProviderConfig,
} from "./model-provider-config.mjs";

const SHARED_CONFIG_CACHE_MS = 15_000;

export const createModelProviderService = ({
  projectRoot,
  usage,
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
  const events = projectEvents(projectRoot, usage);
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
  const homeFor = id => id === CURRENT_MODEL_PROVIDER_ID
    ? defaultCodexHome : path.join(path.resolve(runtimeRoot), id, 'codex-home');
  const usesDefaultHome = id => Boolean(defaultClient) &&
    path.resolve(runtimeRoot, id, 'codex-home') === path.resolve(defaultCodexHome);
  // A directory read checks the channel version before committing. It still blocks
  // deletion, but is not a running client and must not lock the configuration editor.
  const catalogRequests = new Map();
  const isInUse = (id, { editing = false } = {}) => activeUses.has(id) || (!editing && catalogRequests.has(id)) || clientPromises.has(id)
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
    return { billingChannelId: channel, available: true, ...(account ? { billingAccountId: account } : {}) };
  };
  const channelAvailability = id => {
    const { billingAccountId: _internal, ...status } = channelContext(id);
    return status;
  };
  const assertChannelAvailable = channelContext;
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

  let catalogWrite = Promise.resolve();
  const refreshProviderModels = async (providerId) => {
    const id = requireProviderId(providerId);
    if (id === CURRENT_MODEL_PROVIDER_ID) throw statusError("请选择已有配置", 400);
    if (id.startsWith("ccswitch_")) await refreshShared({ force: true });
    else await catalogReady;
    if (catalogRequests.has(id)) return catalogRequests.get(id);
    assertAvailable(id);
    const request = (async () => {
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
      const hints = new Map();
      let modelIds;
      try {
        const url = new URL(`${baseUrl.replace(/\/$/, "")}/models`);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error("地址必须使用 HTTPS");
        modelIds = await fetchProviderModels(fetchModels, url, credential, 10000, id, hints);
      } catch (error) {
        throw error.statusCode ? error : statusError(error.name === "TimeoutError"
          ? "配置模型目录读取超时，请重试" : "配置模型目录读取失败，请检查地址和网络", 502);
      }
      const ids = modelIds.filter(model => id !== GROK_MODEL_PROVIDER_ID || /^grok-/i.test(model));
      const models = ids.map(model => ({ ...(provider.models.find(entry => entry.model === model) || {
        id: model, model, displayName: model, description: provider.displayName, isDefault: false,
        experimental: false,
      }), ...hints.get(model) }));
      const write = catalogWrite.catch(() => {}).then(async () => {
        const latest = await sourceFor();
        if (providerMap.get(id)?.baseUrl !== baseUrl || latest.key !== credential || latest.version !== version) {
          throw statusError("配置在刷新期间已变更，请重新刷新", 409);
        }
        const next = { ...catalogs, [id]: { baseUrl, models } };
        await writeTextFileAtomic(catalogFile, JSON.stringify(next));
        catalogs = next;
        applyCatalog(providerMap.get(id));
      });
      catalogWrite = write;
      await write;
      // Supplier results are usable immediately; official metadata enrichment is optional.
      if (syncModelCatalog && ids.length) void Promise.resolve().then(() => syncModelCatalog(ids))
        .catch(error => console.warn('Negus 模型能力目录同步失败，保留原能力目录', error.name));
      return { count: ids.length, version };
    })();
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
        const nativeEfforts = nativeByModel.get(storedModel.model)?.supportedReasoningEfforts;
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
    instructions = '', input = '', maxOutputTokens = 320, textFormat = null, timeoutMs = 30000, origin, signal, onAccepted,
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
      const sendRequest = (url, options) => providerFetch(provider.id, fetchResponse, url, options, "模型");
      const response = await sendRequest(`${baseUrl}/responses`, {
        method: 'POST',

        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: route.model,
          instructions,
          input,
          reasoning: routeInput.reasoningEffort ? { effort: routeInput.reasoningEffort } : undefined,
          stream: true,
          max_output_tokens: maxOutputTokens,
          ...(textFormat ? { text: { format: textFormat } } : {}),
          store: false,
        }),
      });
      if (response.ok) await onAccepted?.();
      const payload = await readProviderReply(response).catch(error => {
        if (response.ok && error.name === 'TimeoutError') throw error;
        return {};
      });
      signal?.throwIfAborted();
      if (!response.ok || payload.error || (payload.status && payload.status !== "completed")) throw Object.assign(statusError(payload?.error?.message || `选定渠道返回 HTTP ${response.status}`, 502),
        { httpStatus: response.status });
      const text = responseText(payload);
      if (!text) throw Object.assign(statusError('选定渠道没有返回文本', 502), { safeModelError: true });
      return { text, modelProviderId: provider.id, model: route.model,
        reasoningEffort: routeInput.reasoningEffort || '' };
    }); } catch (error) {
      if (signal?.aborted) throw signal.reason;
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
      const codexHome = homeFor(id);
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
        }, { signal });
        return rows.map(row => row.thread.id);
      } finally {
        if (entry && --entry.users === 0 && searchClients.get(id) === entry) {
          entry.timer = setTimeout(() => closeSearch(id), 15000);
          entry.timer.unref();
        }
      }
    },
    async releaseSession(provider, threadId) {
      const client = provider === 'current' || usesDefaultHome(provider) ? defaultClient : ownedClients.get(provider);
      if ((await client?.listLoadedThreadIds?.())?.includes(threadId)) {
        await client.request('thread/unsubscribe',{threadId});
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
    applyNetwork: id => (usesDefaultHome(id) ? defaultClient : ownedClients.get(id))?.applyNetwork?.(),
    homeFor,
    prepareResumeFile: (id, ...args) => prepareResumeFile(homeFor(id), ...args),
    close,
  };
};
