import { readFile, stat } from "node:fs/promises";

// Keep previews inside the existing two-day draft lifecycle. Rewarm on demand after a day.
export function createPreviewMirror(cos, createPreview) {
  const states = new WeakMap();
  const queue = new Set();
  let active = 0;

  async function upload(entry, state, display) {
    const file = await createPreview(entry, display);
    const bytes = await readFile(file);
    const source = await stat(entry.path);
    if (source.size + ":" + source.mtimeMs !== entry.signature) return;
    const key = cos.previewKey(entry.id, entry.signature, display);
    await cos.putPreview(key, bytes);
    state.views[display ? "display" : "thumbnail"] = { key, until: Date.now() + 86400000 };
  }

  async function run(entry) {
    const state = states.get(entry);
    let failed = false;
    for (const display of [false, true]) {
      const view = state.views[display ? "display" : "thumbnail"];
      if (view?.until > Date.now()) continue;
      try {
        await upload(entry, state, display);
      } catch {
        failed = true;
      }
    }
    state.warming = false;
    if (failed) {
      state.retryAfter = Date.now() + 30000;
      if (!state.retried) {
        state.retried = true;
        setTimeout(() => warm(entry), 30001).unref();
      }
    }
  }

  function pump() {
    while (active < 2 && queue.size) {
      const entry = queue.values().next().value;
      queue.delete(entry);
      active++;
      void run(entry).finally(() => { active--; pump(); });
    }
  }

  function warm(entry) {
    const state = states.get(entry) || { views: {} };
    states.set(entry, state);
    if (state.warming || state.retryAfter > Date.now() || queue.size >= 128) return;
    if (state.views.thumbnail?.until > Date.now() && state.views.display?.until > Date.now()) return;
    state.warming = true;
    queue.add(entry);
    setImmediate(pump);
  }

  function links(entry) {
    warm(entry);
    const result = states.get(entry).warming ? { warming: true } : {};
    for (const [kind, view] of Object.entries(states.get(entry).views)) {
      if (view.until <= Date.now()) continue;
      if (!view.url || view.refresh <= Date.now()) {
        view.url = cos.previewUrl(view.key);
        view.refresh = Date.now() + 600000;
      }
      result[kind] = view.url;
    }
    return result;
  }
  return { warm, links };
}
