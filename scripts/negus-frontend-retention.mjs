import fs from "node:fs/promises";
import path from "node:path";
import { readJson, runtime, writeJson } from "./negus-service-common.mjs";

const keep = 3;
async function pruneCopies(directory, pattern, protectedCopy) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const copies = entries.filter(entry => entry.isDirectory() && pattern.test(entry.name))
    .map(entry => path.join(directory, entry.name)).sort().reverse();
  for (const copy of copies.slice(keep - 1)) {
    if (copy !== protectedCopy) await fs.rm(copy, { recursive: true, force: true });
  }
}

// Run under the publication lock, only after the new build has passed its live version check.
export async function retainFrontend(source, webRoot) {
  try {
    const history = await readJson(path.join(runtime, "frontend-release.json"));
    const manifest = path.join(runtime, "frontend-assets.json");
    const { buildId } = await readJson(path.join(source, "version.json"));
    const assets = await fs.readdir(path.join(source, "assets"));
    const older = await readJson(manifest, []);
    const builds = [{ buildId, assets }, ...older.filter(row => row.buildId !== buildId)].slice(0, keep);
    await writeJson(manifest, builds);
    // The first two upgrades also protect clients opened before manifests existed.
    if (builds.length === keep) {
      const needed = new Set(builds.flatMap(row => row.assets));
      const directory = path.join(webRoot, "assets");
      for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
        if (entry.isFile() && /-[\w-]{8}\.(?:js|css|wasm)$/u.test(entry.name) && !needed.has(entry.name)) {
          await fs.unlink(path.join(directory, entry.name));
        }
      }
    }
    await pruneCopies(runtime, /^frontend-build-\d{13}$/u, history?.candidate);
    await pruneCopies(path.join(runtime, "frontend-backups"), /^\d{13}$/u, history?.previous);
  } catch (error) {
    console.warn("[frontend-retention]", error.message);
  }
}
