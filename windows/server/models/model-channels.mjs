import { networkState, proxyFor } from './provider-network.mjs';
import { fetchProviderModels } from "./provider-model-catalog.mjs";
import { randomUUID } from "node:crypto";
import { createModelDefaultsStore } from "./model-defaults-store.mjs";
import { createProviderProbe } from "./provider-probe.mjs";
import path from "node:path";
import { readJson, sendJson } from "../http/request-utils.mjs";

export async function saveModelDefaults(modelProviders, defaults, body, selectionOnly = true) {
  const { providerId, model } = body;
  const shared = providerId?.startsWith('ccswitch_');
  if (shared) {
    const entries = await modelProviders.sharedConfig.list(undefined, { force: true });
    if (!entries.some(entry => 'ccswitch_' + entry.id === providerId) || !model?.startsWith(providerId + '::')) {
      throw Object.assign(new Error('配置已不存在或模型不属于此配置'), { statusCode: 400 });
    }
    if (selectionOnly) await modelProviders.refreshShared({ force: true });
  }
  if (providerId && (!shared || selectionOnly)) modelProviders.resolveRoute({ model, modelProviderId: providerId });
  return defaults.save(body, { selectionOnly });
}

export function channelProtection(entry, modelProviders) {
  if (entry.owner !== 'shared') return '此配置由 Negus 或原生 Codex 管理';
  const providerId = 'ccswitch_' + entry.id;
  if (entry.codexInUse || entry.isCurrent || modelProviders.usesDefaultHome?.(providerId))
    return 'Codex 正在使用此配置';
  return modelProviders.isInUse?.(providerId) ? '配置仍有运行环境在使用' : '';
}

export const createModelChannelRoutes = ({ modelProviders, fushengUsage, projectRoot, fetchImpl = fetch,
  modelDefaults: defaults = createModelDefaultsStore(path.join(projectRoot, "runtime/model-defaults.json")) }) => {
  const probe = modelProviders?.sharedConfig?.resolveDraft
    ? createProviderProbe({ resolveDraft: modelProviders.sharedConfig.resolveDraft, fetchImpl }) : null;
  const emptyTickets = new Map();
  const providerIdOf = entry => entry.owner === "shared" ? "ccswitch_" + entry.id : entry.id;
  const protection = entry => channelProtection(entry, modelProviders);
  const listChannels = async (force = false, includePricing = true) => {
    await modelProviders.refreshShared?.({ force });
    const shared = await modelProviders.sharedConfig.list(includePricing ? entries => fushengUsage?.readChannelRatios(entries, { force }) || {} : undefined, { force });
    const providers = modelProviders.providers?.() || [];
    const rows = shared.map(entry => ({ ...entry, owner: "shared", codexInUse: Boolean(modelProviders.isInUse?.("ccswitch_" + entry.id, { editing: true }) || modelProviders.usesDefaultHome?.("ccswitch_" + entry.id)) }));
    await Promise.all(providers.filter(entry => !entry.id.startsWith("ccswitch_") &&
      entry.id !== "current").map(async provider => {
      const configured = await modelProviders.isProviderConfigured?.(provider.id);
      rows.unshift({ id: provider.id, name: provider.displayName, baseUrl: provider.baseUrl,
        model: provider.defaultModel, owner: "builtin", editable: false,
        configured: Boolean(configured), switchable: Boolean(configured) });
    }));
    return rows;
  };
  const refreshChannelCatalog = async (providerId) => {
    const entries = await listChannels(true, false);
    const targets = entries.filter(entry => entry.configured && entry.switchable !== false &&
      (!providerId || providerIdOf(entry) === providerId));
    if (providerId && !targets.length) throw Object.assign(new Error("此配置没有可查询的供应商目录"), { statusCode: 400 });
    for (const [key, ticket] of emptyTickets) if (ticket.expires < Date.now()) emptyTickets.delete(key);
    const refresh = async entry => {
      const id = providerIdOf(entry);
      const result = { id, name: entry.name, owner: entry.owner };
      try {
        const { count, version } = await modelProviders.refreshProviderModels(id);
        if (count !== 0) return { ...result, count };
        const reason = protection(entry);
        if (reason || !version) return { ...result, count, protected: reason || "缺少配置版本，请重新刷新" };
        const ticket = randomUUID();
        emptyTickets.set(ticket, { id, version, expires: Date.now() + 300000 });
        return { ...result, count, ticket };
      } catch (error) {
        return { ...result, error: error.message };
      }
    };
    // A slow provider occupies only its own slot, not the entire batch.
    const results = new Array(targets.length);
    const pending = targets.entries();
    await Promise.all(Array.from({ length: Math.min(5, targets.length) }, async () => {
      for (const [index, entry] of pending) results[index] = await refresh(entry);
    }));
    return results;
  };
  const removeChannel = async (id, version, requireEmpty = false) => {
    const entry = (await listChannels(true, false)).find(row => row.owner === "shared" && row.id === id);
    if (!entry) throw Object.assign(new Error("配置已不存在，请刷新"), { statusCode: 409 });
    const reason = protection(entry);
    if (reason) throw Object.assign(new Error(reason), { statusCode: 409 });
    const remove = () => modelProviders.sharedConfig.remove(id, version);
    const result = await (modelProviders.removeSharedProvider
      ? modelProviders.removeSharedProvider(providerIdOf(entry), remove, { requireEmpty }) : remove());
    await defaults.save({}, { selectionOnly: true, ifProvider: "ccswitch_" + id });
    await modelProviders.refreshShared({ force: true });
    return result;
  };
  return async (request, response, url) => {
    if (url.pathname === '/api/model-defaults' || url.pathname === '/api/model-defaults/selection') {
      response.setHeader('Cache-Control', 'no-store');
      if (request.method === 'GET' && url.pathname === '/api/model-defaults') { sendJson(response, await defaults.read()); return true; }
      if (request.method === 'POST') {
        const body = await readJson(request, 4096);
        sendJson(response, await saveModelDefaults(modelProviders, defaults, body, url.pathname.endsWith("/selection")));
        return true;
      }
    }
    if (url.pathname === '/api/model-channels' && modelProviders?.sharedConfig) {
      response.setHeader('Cache-Control', 'no-store');
      if (request.method === 'GET') {
        const force = url.searchParams.get('refresh') === '1';
        if (url.searchParams.get('pricing') === '0') {
          sendJson(response, { channels: await listChannels(force, false) });
          return true;
        }
        const [channels, pricing] = await Promise.all([
          listChannels(force),
          fushengUsage?.readPublicRatios?.({ force }).catch(() => null),
        ]);
        sendJson(response, { channels, pricing });
        return true;
      }
      if (request.method === 'POST') {
        const body = await readJson(request, 16384);
        if (body.action === 'network') {
          const id = body.modelProviderId;
          if (!(await listChannels(false,false)).some(entry=>providerIdOf(entry)===id))
            throw Object.assign(new Error('请选择已有配置'),{statusCode:400});
          const previous = networkState(id);
          if (body.mode && body.mode !== previous.mode) {
            networkState(id,body.mode);
            try {
              proxyFor(id);
              await modelProviders.applyNetwork?.(id);
            } catch(error) {
              networkState(id,previous.mode);
              throw error;
            }
          }
          sendJson(response,networkState(id));
          return true;
        }
        if (body.action === 'discover' || body.action === 'test') {
          if (!probe) throw new Error('配置测试暂不可用');
          sendJson(response, await probe(body));
          return true;
        }
        if (body.action === "delete") {
          sendJson(response, await removeChannel(String(body.id || ""), body.expectedVersion));
          return true;
        }
        if (body.id) {
          await modelProviders.refreshShared?.({ force: true });
          if ((body.action !== "saveDefaultModel" || body.reasoningEffort !== undefined)
            && (modelProviders.isInUse?.("ccswitch_" + body.id, { editing: true }) || modelProviders.usesDefaultHome?.("ccswitch_" + body.id))) {
            throw Object.assign(new Error("Codex 正在使用此配置"), { statusCode: 409 });
          }
        }
        const commit = () => body.action === "rename"
          ? modelProviders.sharedConfig.rename(body.id, body.name, body.expectedVersion)
          : modelProviders.sharedConfig.save(body);
        const result = body.id ? await defaults.saveChannel(commit) : await commit();
        try { await modelProviders.refreshShared({ force: true }); }
        catch { result.syncFailed = true; }
        sendJson(response, result);
        return true;
      }
    }
    if (url.pathname === "/api/model-channels/catalog" && request.method === "POST" && modelProviders?.sharedConfig) {
      const body = await readJson(request, 16384);
      if (body.action === "refresh") {
        sendJson(response, { results: await refreshChannelCatalog(String(body.providerId || "")) });
        return true;
      }
      if (body.action === "delete-empty" && Array.isArray(body.tickets)) {
        const results = [];
        for (const key of new Set(body.tickets)) {
          const ticket = emptyTickets.get(key);
          if (!ticket || ticket.expires < Date.now()) {
            results.push({ ticket: key, error: "删除确认已失效，请重新刷新" });
            continue;
          }
          emptyTickets.delete(key);
          try {
            const current = await modelProviders.refreshProviderModels(ticket.id);
            if (current.count !== 0 || current.version !== ticket.version) throw new Error("目录或配置已变更，请重新刷新");
            await removeChannel(ticket.id.slice(9), ticket.version, true);
            results.push({ ticket: key, deleted: true });
          } catch (error) {
            results.push({ ticket: key, error: error.message });
          }
        }
        sendJson(response, { results });
        return true;
      }
      throw Object.assign(new Error("无效的目录操作"), { statusCode: 400 });
    }
    if (url.pathname === "/api/fusheng/models/check" && request.method === "POST") {
      const body = await readJson(request, 8192);
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (!apiKey || apiKey.length > 4096 || /[\r\n]/u.test(apiKey)) {
        sendJson(response, { error: "请输入有效的 API Key" }, 400);
        return true;
      }
      try {
        const models = await fetchProviderModels(fetchImpl, "https://fushengyunsuan.cn/v1/models", apiKey, 15000);
        sendJson(response, { models: models.sort() });
      } catch (error) {
        sendJson(response, { error: error.statusCode ? error.message : error.name === "TimeoutError"
          ? "模型目录查询超时，请重试" : "模型目录查询失败，请检查地址和网络" }, 502);
      }
      return true;
    }
    return false;
  };
};
