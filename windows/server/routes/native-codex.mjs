import { nativePages } from '../native-pages.mjs';
import { readJson, sendJson } from '../http/request-utils.mjs';

const invalid = message => Object.assign(new Error(message), { statusCode: 400 });

async function skills(client, root, forceReload) {
  const { data } = await client.request('skills/list', { cwds: [root], forceReload });
  if (!data.length) throw Error('Codex 未返回技能目录');
  return data[0];
}

async function betaFeatures(client) {
  const rows = await nativePages(client, 'experimentalFeature/list', {});
  return rows.filter(row => row.stage === 'beta');
}

export function nativeCodexRoutes({ modelProviders, projectRoot }) {
  return async (request, response, url) => {
    const isSkill = url.pathname === '/api/codex/skills';
    if (!isSkill && url.pathname !== '/api/codex/experiments') return false;
    if (!['GET', 'POST'].includes(request.method)) return false;
    const provider = url.searchParams.get('provider') || 'current';
    const client = await modelProviders.getClient({ modelProviderId: provider });
    const write = request.method === 'POST';
    const body = write ? await readJson(request) : null;
    if (write && typeof body?.enabled !== 'boolean') throw invalid('请选择开启或关闭');
    if (isSkill) {
      let list = await skills(client, projectRoot, write || url.searchParams.has('refresh'));
      if (write) {
        const skill = list.skills.find(item => item.path === body.path && item.name === body.name);
        if (!skill) throw invalid('技能目录已变化，请刷新');
        await client.request('skills/config/write', { path: skill.path, enabled: body.enabled });
        list = await skills(client, projectRoot, true);
        if (list.skills.find(item => item.path === skill.path)?.enabled !== body.enabled)
          throw Error('Codex 未应用该技能设置');
      }
      sendJson(response, { errors: list.errors.length, items: list.skills.map(({ name, path, enabled, description }) =>
        ({ name, path, enabled, description })) });
    } else {
      let items = await betaFeatures(client);
      if (write) {
        if (!items.some(item => item.name === body.name)) throw invalid('仅可更改 Codex 列出的 Beta 功能');
        await client.request('config/value/write', {
          keyPath: 'features.' + body.name, value: body.enabled, mergeStrategy: 'replace', reloadUserConfig: true,
        });
        items = await betaFeatures(client);
        if (items.find(item => item.name === body.name)?.enabled !== body.enabled)
          throw Error('Codex 未应用该实验设置');
      }
      sendJson(response, { items });
    }
    return true;
  };
}
