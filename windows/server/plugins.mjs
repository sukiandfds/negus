import { readdir, readFile, access } from 'node:fs/promises';

const root = new URL('../../negus-plugins/', import.meta.url);
const folders = await readdir(root, { withFileTypes: true }).catch(error => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
export const plugins = [];
for (const folder of folders) {
  if (!folder.isDirectory() || !/^[a-z][a-z0-9-]*$/.test(folder.name)) continue;
  const base = new URL(folder.name + '/', root);
  try {
    const { id, name, view = id, load = 'demand', icon, actions = [], chat = false } =
      JSON.parse(await readFile(new URL('plugin.json', base), 'utf8'));
    if (id !== folder.name || typeof name !== 'string' || !name.trim() ||
        !['startup', 'idle', 'demand'].includes(load) || !Array.isArray(actions) ||
        !actions.every(action => /^[a-z][a-z0-9_]*$/.test(action)) ||
        typeof view !== 'string' || typeof chat !== 'boolean' || plugins.some(plugin => plugin.view === view)) {
      throw Error('插件清单无效或入口重复');
    }
    await access(new URL('frontend/index.tsx', base));
    const endpoint = new URL('mcp/index.mjs', base);
    const register = (await import(endpoint.href)).default;
    if (typeof register !== 'function') throw Error('缺少 MCP 注册函数');
    plugins.push({ id, name, view, load, icon, actions, chat, register });
  } catch (error) {
    console.warn('跳过插件', folder.name, error.message);
  }
}
