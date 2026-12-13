import path from "node:path";
import { readJson, sendJson } from "../http/request-utils.mjs";
import { readJsonFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";

const pinFile = root => path.join(root || ".", "runtime/conversation-pins.json");
export const readPins = root => readJsonFile(pinFile(root), { revision: 0, times: {} });

export const createEmployeeProjectDirectoryRoutes = ({ directory, projectRoot }) => {
  let writes = Promise.resolve();
  return async (request, response, url) => {
    if (url.pathname === "/api/project-directory" && request.method === "GET") {
      const [list, pins] = await Promise.all([directory.list(), readPins(projectRoot)]);
      sendJson(response, { ...list, pins });
      return true;
    }
    if (url.pathname !== "/api/project-directory/pin" || request.method !== "POST") return false;
    const { id, pinned, legacy } = await readJson(request);
    const valid = key => typeof key === "string" && key.length > 0 && key.length <= 512 && !(key in Object.prototype);
    const importing = Array.isArray(legacy) && legacy.every(valid);
    if (!importing && !(valid(id) && typeof pinned === "boolean")) {
      sendJson(response, { error: "无效的置顶操作" }, 400); return true;
    }
    const save = writes.then(async () => {
      const pins = await readPins(projectRoot);
      if (importing) {
        // Unknown historic times tie, so the existing activity ordering is retained.
        for (const key of legacy) pins.times[key] ??= 1;
      } else if (Boolean(pins.times[id]) !== pinned || !(id in pins.times)) {
        pins.times[id] = pinned ? Math.max(Date.now(), pins.revision + 1) : 0;
      }
      pins.revision = Math.max(Date.now(), pins.revision + 1);
      await writeJsonFileAtomic(pinFile(projectRoot), pins);
      return pins;
    });
    writes = save.catch(() => {});
    sendJson(response, await save);
    return true;
  };
};
