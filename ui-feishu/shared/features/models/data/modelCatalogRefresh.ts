import { useSyncExternalStore } from "react";
import { postJson } from "../../../shared/api/http";
import { currentConversationId } from "../../../shared/api/conversationScope";
import { modelApi } from "./modelApi";
import { modelCatalogFor } from "./modelCatalogCache";

export const refreshModelCatalog = (
  providerId = "",
  conversationId = currentConversationId(),
  invalidate = true,
) => modelCatalogFor(conversationId).refresh(async () => {
  const models = await modelApi.list(AbortSignal.timeout(15000), providerId || undefined, conversationId);
  return models.filter((entry) => entry.available !== false);
}, invalidate);

export type CatalogResult = { id: string; name: string; owner?: string; count?: number | null; error?: string; protected?: string; ticket?: string };

const refreshConfiguredModels = async (providerId = "") => {
  const scope = currentConversationId();
  const result = await postJson<{ results: CatalogResult[] }>("/api/model-channels/catalog",
    { action: "refresh", providerId }, AbortSignal.timeout(90000));
  if (!Array.isArray(result.results)) throw new Error("模型目录刷新需要更新后端");
  await refreshModelCatalog("", scope);
  if (currentConversationId() !== scope) await refreshModelCatalog();
  return result.results;
};

type Job = { pending: boolean; error?: string; notice?: string };
const jobs = new Map<string, Job>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const publish = (key: string, job: Job) => {
  jobs.set(key, job);
  listeners.forEach(listener => listener());
};
export const useModelJob = (key: string) => useSyncExternalStore(subscribe, () => jobs.get(key));

export async function runModelJob(key: string, run: () => Promise<string | undefined>) {
  if (jobs.get(key)?.pending) return;
  publish(key, { pending: true });
  try {
    const notice = await run();
    publish(key, { pending: false, notice });
  } catch (reason) {
    publish(key, { pending: false, error: reason instanceof Error ? reason.message : "请求失败，请重试" });
  }
}

// One supplier refresh per configuration, including overlap with refresh-all.
function catalogPending(provider: string) {
  if (!provider) return Array.from(jobs).some(([key, job]) => key.startsWith("catalog:") && job.pending);
  return Boolean(jobs.get("catalog:")?.pending || jobs.get("catalog:" + provider)?.pending);
}

export function useCatalogRefresh(provider: string) {
  const pending = useSyncExternalStore(subscribe, () => catalogPending(provider));
  const local = useModelJob("catalog:" + provider);
  return { pending, error: local?.error };
}

export function updateCatalog(provider: string, onEmpty: (results: CatalogResult[]) => void) {
  if (catalogPending(provider)) return;
  return runModelJob("catalog:" + provider, async () => {
    const results = await refreshConfiguredModels(provider);
    if (!provider) for (const row of results) {
      publish("catalog:" + row.id, { pending: false, error: row.error });
    }
    const empty = results.filter(row => row.count === 0);
    if (empty.length) onEmpty(empty);
    const failures = results.filter(row => row.error);
    if (failures.length) throw new Error(failures.map(row => row.name + "：" + row.error).join("；"));
    return undefined;
  });
}
