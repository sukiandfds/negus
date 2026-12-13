import { useCallback, useEffect, useRef, useState } from "react";
import { usageApi } from "../data/usageApi";
import type { FushengUsageSnapshot } from "../model/types";
import { readStorage, writeStorage } from "../../../shared/state/storage";

const CACHE_KEY = "negus:fusheng-usage";
const LEGACY_CACHE_KEY = "codex-collab:fusheng-usage";

const readCachedSnapshot = (): FushengUsageSnapshot | null => {
  const value = readStorage<Partial<FushengUsageSnapshot>>(CACHE_KEY)
    || readStorage<Partial<FushengUsageSnapshot>>(LEGACY_CACHE_KEY);
  if (value?.provider !== "fusheng"
    || !value.updatedAt
    || !value.queryDate
    || !value.today
    || !value.account
    || !value.featuredGroup
    || !value.groupRatios) return null;
  return value as FushengUsageSnapshot;
};

export function useUsageMonitor() {
  const [snapshot, setSnapshot] = useState<FushengUsageSnapshot | null>(readCachedSnapshot);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestController = useRef<AbortController | null>(null);

  const refresh = useCallback(async (force = false, turnId = "") => {
    if (requestController.current) return false;
    const controller = new AbortController();
    requestController.current = controller;
    setLoading(true);
    setError("");
    try {
      const next = await usageApi.read(force, turnId, controller.signal);
      setSnapshot(next);
      // The live snapshot remains usable when browser storage is unavailable.
      writeStorage(CACHE_KEY, next);
      return true;
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
      return false;
    } finally {
      if (requestController.current === controller) requestController.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => () => {
    requestController.current?.abort();
  }, []);

  return { snapshot, loading, error, refresh };
}
