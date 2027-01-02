import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { fetchJson } from '../../../shared/api/http';
import { createCachedResource } from '../../../shared/state/localCache';
import { channelProviderId, useModelDefaults } from '../model/modelDefaults';
import type { CodexModel } from '../model/types';

export type Channel = { version?: string; owner?: "shared" | "native" | "builtin"; codexInUse?: boolean; hasCredential?: boolean; configured?: boolean; reasoningEffort?: string; id: string; name: string; baseUrl?: string; model?: string; availableModel?: string; multiplier?: string; editable: boolean; switchable?: boolean; priceRatio?: number; priceGroup?: string; modelKey?: string; isCurrent?: boolean };
const channelCacheKey = 'negus-model-channels-v2';
const validChannels = (value: unknown): value is Channel[] => Array.isArray(value)
  && value.every((entry) => Boolean(entry) && typeof entry === 'object'
    && typeof (entry as Channel).id === 'string' && typeof (entry as Channel).name === 'string');
type ChannelList = { channels: Channel[]; pricing?: Record<string, number> };
const channelCatalog = createCachedResource<ChannelList>(channelCacheKey + ':metadata', (value): value is ChannelList =>
  Boolean(value) && validChannels((value as ChannelList).channels),
  (next, previous) => ({ ...next, pricing: next.pricing || previous?.pricing }));
let localLoaded = false;
let pricingLoaded = false;
let pricingRequest: Promise<void> | undefined;
let revision = 0;

// Ratios are supplementary. Never make a save or a local read wait for pricing.
function refreshPrices(force: boolean) {
  if (pricingRequest || (!force && pricingLoaded)) return;
  const token = revision;
  pricingRequest = fetchJson<ChannelList>('/api/model-channels' + (force ? '?refresh=1' : ''), AbortSignal.timeout(15000))
    .then(result => {
      const current = channelCatalog.getSnapshot().data;
      if (!current || revision !== token) return;
      const prices = new Map(result.channels.map(row => [row.id, row]));
      channelCatalog.restore({ pricing: result.pricing, channels: current.channels.map(row => {
        const source = prices.get(row.id);
        if (!source || source.version !== row.version || source.baseUrl !== row.baseUrl) return row;
        const { priceRatio, priceGroup, multiplier } = source;
        return { ...row, priceRatio, priceGroup, multiplier };
      }) });
      pricingLoaded = true;
    }).catch(() => {}).finally(() => {
      pricingRequest = undefined;
      if (token !== revision) refreshPrices(false);
    });
}

export async function readChannels(force = false, localOnly = false) {
  const cached = channelCatalog.getSnapshot().data;
  if (force) { revision++; pricingLoaded = false; }
  const result = !force && cached && localLoaded ? cached : await channelCatalog.refresh(
    () => fetchJson<ChannelList>('/api/model-channels?pricing=0' + (force ? '&refresh=1' : ''), AbortSignal.timeout(15000)),
    force,
  );
  localLoaded = true;
  if (!localOnly || force) refreshPrices(force);
  return result.channels;
}

function groupModels(models: CodexModel[]) {
  const groups = new Map<string, CodexModel[]>();
  for (const model of models) {
    const id = model.modelProviderId || 'current';
    if (!groups.has(id)) groups.set(id, []);
    if (model.available !== false) groups.get(id)!.push(model);
  }
  return groups;
}

const fallback = (models: CodexModel[]) => models.find(model => model.isDefault) || models[0];
function builtInChannels(groups: Map<string, CodexModel[]>, currentModel: string, channels: Channel[]): Channel[] {
  const prices = new Map(channels.map(entry => [entry.id, entry]));
  return [...groups].flatMap(([id, available]) => {
    if (id === 'current' || id.startsWith('ccswitch_')) return [];
    const model = available.find(entry => entry.model === currentModel) || fallback(available);
    if (!model) return [];
    const { configured, reasoningEffort, baseUrl, priceRatio, priceGroup, multiplier, model: preferred } = prices.get(id) || {};
    return [{ configured, reasoningEffort, baseUrl, priceRatio, priceGroup, multiplier, id,
      name: model.providerDisplayName || id, model: preferred || model.model, availableModel: model.model,
      modelKey: model.model, editable: false, switchable: true }];
  });
}

export function useChannelCatalog(models: CodexModel[], currentModel: string, mode: "menu" | "manage" | false = "manage") {
  const { data, refreshing, error } = useSyncExternalStore(channelCatalog.subscribe, channelCatalog.getSnapshot);
  const defaults = useModelDefaults();
  useEffect(() => {
    if (!mode) {
      void readChannels(false, true).catch(() => {});
      return;
    }
    void readChannels(false, mode === "menu").catch(() => {});
    const refresh = (event: Event) => {
      if (!(event as CustomEvent).detail?.channelsLoaded) void readChannels(true, true).catch(() => {});
    };
    window.addEventListener('negus-channels-updated', refresh);
    return () => window.removeEventListener('negus-channels-updated', refresh);
  }, [mode]);
  const catalog = useMemo(() => {
    const channels = data?.channels || [];
    const groups = groupModels(models);
    const managed = channels.some(entry => entry.owner);
    const configured = channels.filter(entry => entry.id !== 'current' && (managed || !entry.modelKey)).map(entry => {
      const available = groups.get(channelProviderId(entry)) || [];
      const preferred = !managed && available.find(model => model.model === currentModel)
        || available.find(model => model.model.split('::').at(-1) === entry.model)
        || fallback(available);
      return { ...entry, availableModel: preferred?.model };
    });
    const all = managed ? configured : [...builtInChannels(groups, currentModel, channels), ...configured];
    const archived = new Set(defaults.archivedProviderIds);
    const managementChannels = all.filter(entry => !archived.has(channelProviderId(entry))
      && (entry.owner === 'shared' || (entry.switchable !== false && (entry.availableModel || entry.configured))));
    const channelOptions = managementChannels.filter(entry => entry.switchable !== false && entry.availableModel);
    return { channels, managed, managementChannels, channelOptions };
  }, [models, currentModel, data, defaults.archivedProviderIds]);
  return { ...catalog, defaults, load: readChannels, channelsLoading: refreshing, channelError: error };
}
