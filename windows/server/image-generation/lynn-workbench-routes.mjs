import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { imageInstallationRoot } from './image-settings.mjs';

const codeRoot = (() => {
  let current = path.dirname(fileURLToPath(import.meta.url));
  while (true) {
    if (path.basename(current) === 'releases' && path.basename(path.dirname(current)) === 'runtime') {
      return path.dirname(path.dirname(current));
    }
    const parent = path.dirname(current);
    if (parent === current) return imageInstallationRoot;
    current = parent;
  }
})();

export const resolveLynnProjectId = async ({ directory, projectRoot, fallback = 'negus' }) => {
  let projects = [];
  try { projects = (await directory?.list?.())?.projects || []; } catch {}
  const sameRoot = projects.find(project => project.kind === 'personal'
    && project.root && path.resolve(project.root) === path.resolve(projectRoot));
  if (sameRoot?.projectId) return sameRoot.projectId;
  const named = projects.find(project => project.projectId === fallback || project.id === fallback);
  if (named?.projectId) return named.projectId;
  const personal = projects.filter(project => project.kind === 'personal');
  return personal.length === 1 ? personal[0].projectId : fallback;
};

// Negus owns authentication and the image service. The independent repository
// owns uploads, clothing grouping, task recovery and its phone UI.
export const createLynnWorkbenchRoutes = (options = {}) => {
  const imageService = options.imageService;
  const projectId = options.projectId || 'negus';
  const root = options.root || process.env.NEGUS_LYNN_ROOT || path.resolve(codeRoot, '../lynn-photo-workbench');
  const dataDir = options.dataDir || process.env.NEGUS_LYNN_DATA_DIR || path.join(root, 'data/mobile');
  const cardPath = options.cardPath || path.join(codeRoot, '笔记/资料库/仿拍人设/默认人设模卡.jpg');
  const defaultPersona = async owner => {
    if (owner !== projectId) throw Object.assign(Error('请在当前项目提供人设图'), { statusCode: 403, publicWorkError: true });
    return fs.readFile(cardPath).catch(() => {
      throw Object.assign(Error('请上传人设图，默认白衣模卡读取失败'), { statusCode: 400, publicWorkError: true });
    });
  };
  // Crop coordinates belong to the approved 3264 × 2176 card only.
  const cropFace = async (file, hash) => {
    if (hash !== '3bc6d2b09d42761ef94a78dccaaa2f8258ff4087962d4c7caef7b24d1aafd228') return null;
    const { default: sharp } = await import('sharp');
    return sharp(file).extract({ left: 30, top: 120, width: 1460, height: 1460 }).png().toBuffer();
  };
  let loading;
  const load = () => {
    if (!loading) {
      loading = Promise.all([
        import(pathToFileURL(path.join(root, 'server/task-service.mjs')).href),
        import(pathToFileURL(path.join(root, 'server/mobile-route.mjs')).href),
      ]).then(([taskModule, routeModule]) => {
        const assetUrl = name => `/api/apps/lynn/api/assets/${name}`;
        const tasks = taskModule.createPhotoTaskService({ imageService, dataDir, projectId, assetUrl, defaultPersona, cropFace });
        const mobile = routeModule.createMobileRoute({
          tasks,
          projectId,
          dataDir,
          distDir: path.join(root, 'dist'),
        });
        return { tasks, route: mobile.route };
      }).catch(error => {
        loading = null;
        throw error;
      });
    }
    return loading;
  };
  const route = async (request, response, url) => {
    if (!url.pathname.startsWith('/api/apps/lynn/')) return false;
    return (await load()).route(request, response, url);
  };
  const tasks = {
    defaultPersona,
    upload: (...args) => load().then(service => service.tasks.upload(...args)),
    create: (...args) => load().then(service => service.tasks.create(...args)),
    get: (...args) => load().then(service => service.tasks.get(...args)),
    list: (...args) => load().then(service => service.tasks.list(...args)),
    listOutfits: (...args) => load().then(service => service.tasks.listOutfits(...args)),
    readAsset: (...args) => load().then(service => service.tasks.readAsset(...args)),
  };
  return { route, tasks };
};
