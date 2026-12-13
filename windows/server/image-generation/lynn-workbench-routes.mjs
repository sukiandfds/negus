import { AsyncLocalStorage } from 'node:async_hooks';
import { createHappyEveringImageClient } from './happyevering-client.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFastImageClient } from './fast-image-client.mjs';
import { createImageSettingsStore, requireImageConnection, imageInstallationRoot } from './image-settings.mjs';

// Only the mount lives in Negus. UI, uploads and jobs belong to the independent repository.
export const createLynnWorkbenchRoutes = () => {
  let route;
  const store = createImageSettingsStore();
  const approved = new AsyncLocalStorage();
  return async (request, response, url, snapshot) => {
    if (!url.pathname.startsWith('/api/apps/lynn/')) return false;
    if (!route) {
      const root = process.env.NEGUS_LYNN_ROOT || path.resolve(imageInstallationRoot, '../lynn-photo-workbench');
      route = import(pathToFileURL(path.join(root, 'server/mobile-route.mjs')).href).then(({ createMobileRoute }) => createMobileRoute({
        createClient: createFastImageClient,
        getConnection: async () => {
          const settings = approved.getStore() || await store.read();
          const entry = settings.configurations.find(item => item.id === settings.defaultId);
          if (!entry) throw Object.assign(new Error('请先在 Negus 设置 → 图片生成中选择供应商'), { statusCode: 400 });
          const connection = requireImageConnection(entry);
          const models = await createHappyEveringImageClient(connection).listModels();
          if (!models.length) throw Object.assign(new Error('当前供应商没有可用的 GPT Image 模型'), { statusCode: 422 });
          return { ...connection, model: models[0] };
        },
      })).catch(error => { route = null; throw error; });
    }
    return approved.run(snapshot, await route, request, response, url);
  };
};
