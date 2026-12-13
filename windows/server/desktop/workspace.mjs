import path from 'node:path';
import { readJson, sendJson } from '../http/request-utils.mjs';
import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';
import { validTiles, defaultTiles, automationTile } from './layout.mjs';

const defaults = {
  tiles: [...defaultTiles, automationTile], origins: ['user','assistant','employee'], hiddenModels: [], expanded: null,
};
function valid(key, value) {
  if (key === 'tiles') return validTiles(value);
  return Array.isArray(value) && value.length <= 2048 && new Set(value).size === value.length
    && value.every(x => typeof x === 'string' && x.length <= 512 && (key !== 'origins' || defaults.origins.includes(x)));
}

export function createWorkspaceRoutes(projectRoot) {
  const file = path.join(projectRoot, 'runtime', 'desktop-workspace.json');
  let pending = Promise.resolve();
  return async (req, res, url) => {
    const migrate = url.pathname === '/api/desktop/migrate';
    if (!migrate && url.pathname !== '/api/desktop/workspace') return false;
    const write = req.method === 'POST';
    const { key, scope = '', value, revision } = write
      ? await readJson(req, 4 * 1024 * 1024) : Object.fromEntries(url.searchParams);
    if ((!write && (migrate || req.method !== 'GET')) || typeof key !== 'string' || !Object.hasOwn(defaults, key)
      || typeof scope !== 'string' || scope.length > 1024 || !!scope !== (key === 'expanded') || (write && !valid(key,value))) {
      sendJson(res, { error:'工作台设置无效' }, 400);
      return true;
    }
    const name = key + ':' + scope;
    const run = async () => {
      const data = await readJsonFile(file, {});
      const current = data[name] || { value:defaults[key], revision:0 };
      if (!write || (migrate && current.revision)) return sendJson(res, current);
      if (!migrate && revision !== current.revision) return sendJson(res, { error:'设置已更新，请按最新版本操作' }, 409);
      if (current.revision && JSON.stringify(value) === JSON.stringify(current.value)) return sendJson(res, current);
      data[name] = { value, revision:current.revision + 1 };
      await writeJsonFileAtomic(file, data, { mode:0o600, space:0 });
      sendJson(res, data[name]);
    };
    const work = pending.then(run);
    pending = work.catch(() => {});
    await work;
    return true;
  };
}
