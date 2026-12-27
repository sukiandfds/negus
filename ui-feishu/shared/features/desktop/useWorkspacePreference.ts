import { observeProjectStream } from "../../shared/api/projectEvents";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { fetchJson, postJson } from "../../shared/api/http";
import { readStorage, writeStorage } from "../../shared/state/storage";
import { writeLocalCache } from "../../shared/state/localCache";

type Preference = "theme" | "origins" | "hiddenModels" | "expanded" | "tiles";
type Saved<T> = { revision: number; value: T };

function preference<T>(key: Preference, initial: T, storageKey: string, scope: string) {
  const path = "/api/desktop/workspace";
  const query = new URLSearchParams({ key, scope });
  const migrate = key !== "theme" && initial != null && readStorage(storageKey) != null;
  const listeners = new Set<() => void>();
  let snapshot = { value: initial, error: false };
  let revision: number | undefined;
  let pending = Promise.resolve();
  let version = 0;
  let stale = 0;
  const show = (value: T, error = false) => {
    snapshot = { value, error };
    listeners.forEach(fn => fn());
  };
  const store = (saved: Saved<T>, ticket: number) => {
    revision = saved.revision;
    if (ticket !== version) return;
    if (saved.revision) {
      if (key === "tiles") writeLocalCache(storageKey, saved.value);
      else writeStorage(storageKey, saved.value);
    }
    show(saved.value);
  };
  const load = async (ticket: number) => {
    let saved = await fetchJson<Saved<T>>(path + "?" + query);
    if (!saved.revision && migrate)
      saved = await postJson<Saved<T>>("/api/desktop/migrate", { key, scope, value: initial });
    if (ticket === version || revision == null) store(saved, ticket);
  };
  const active = key !== "expanded" || Boolean(scope);
  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    get: () => snapshot,
    load(refresh = false) {
      if (!active || (!refresh && revision != null)) return;
      const ticket = version;
      pending = pending.then(() => refresh || revision == null ? load(ticket) : undefined).catch(() => show(snapshot.value, true));
    },
    save(value: T) {
      if (!active || (!snapshot.error && JSON.stringify(value) === JSON.stringify(snapshot.value))) return;
      const ticket = ++version;
      show(value);
      pending = pending.then(async () => {
        if (ticket <= stale) return;
        if (revision == null) await load(ticket - 1);
        store(await postJson<Saved<T>>(path, { key, scope, value, revision }), ticket);
      }).catch(async () => {
        // A concurrent editor won. Fetch its revision before accepting another change.
        revision = undefined;
        stale = version;
        await load(stale).catch(() => {});
        show(snapshot.value, true);
      });
    },
  };
}

export function useWorkspacePreference<T>(key: Preference, initial: () => T, storageKey: string, scope = "") {
  const state = useMemo(() => preference(key, initial(), storageKey, scope), [key, storageKey, scope]);
  const { value, error } = useSyncExternalStore(state.subscribe, state.get);
  useEffect(() => {
    state.load();
    const stream = observeProjectStream();
    const feature = key === "tiles" ? "workspace_tile_set" : "workspace_preference_set";
    stream.onmessage = event => {
      const update = JSON.parse(event.data);
      if (update.type === "feature_changed" && update.feature === feature) state.load(true);
    };
    let disconnected = false;
    stream.onerror = () => { disconnected = true; };
    stream.onopen = () => { if (disconnected) state.load(true); disconnected = false; };
    return () => stream.close();
  }, [state, key]);
  return [value, state.save, error] as const;
}
