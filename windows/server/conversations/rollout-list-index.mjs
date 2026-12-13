import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";
import { createJsonWriter, readJsonFile } from "../persistence/json-file.mjs";
import { conversationSourceRevision } from "./conversation-version-store.mjs";

// Only fallback files missing from the native catalog need a local preview.
export function createRolloutListIndex(projectRoot, roots, projectHeaders, readSession) {
  const key = createHash("sha256").update(JSON.stringify(roots)).digest("hex");
  const file = path.join(projectRoot, "runtime", "conversation-index", key + ".json");
  const writer = createJsonWriter(file, () => Object.fromEntries(rows), { mode: 0o600, space: 0 });
  let rows;
  let loading;

  async function load() {
    try { return new Map(Object.entries(await readJsonFile(file, {}))); }
    catch { return new Map(); } // Rebuild a missing or damaged cache from the original history.
  }

  return async (headers, covered) => {
    rows ??= await (loading ??= load());
    let changed = false;
    for (const file of rows.keys()) {
      if (!projectHeaders.has(file)) {
        rows.delete(file);
        changed = true;
      }
    }
    const sessions = [];
    // Bound concurrent full reads on first import of old, unindexed conversations.
    for (let i = 0; i < headers.length; i += 8) {
      await Promise.all(headers.slice(i, i + 8).map(async header => {
        const revision = conversationSourceRevision(await stat(header.file));
        if (covered?.get(header.threadId) === revision) return;
        let summary = rows.get(header.file);
        if (summary?.sourceRevision !== revision || summary.threadId !== header.threadId) {
          const { messages, ...next } = await readSession(header, true);
          summary = next;
          rows.set(header.file, summary);
          changed = true;
        }
        if (summary.messageCount) sessions.push(summary);
      }));
    }
    if (changed) await writer.persist().catch(error => console.warn("[conversation-index]", error.message));
    return sessions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  };
}
