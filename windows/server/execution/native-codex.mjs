import { nativePages } from './native-pages.mjs';
import { readJson, sendJson } from '../http/request-utils.mjs';
import path from 'node:path';
import { createCodexSkillPreferencesStore } from './codex-skill-preferences.mjs';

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
  const skillPreferences = createCodexSkillPreferencesStore(
    path.join(projectRoot, 'runtime', 'codex-skill-panel-preferences.json'),
  );
  return async (request, response, url) => {
    const isSkill = url.pathname === '/api/codex/skills';
    if (!isSkill && url.pathname !== '/api/codex/experiments') return false;
    if (!['GET', 'POST'].includes(request.method)) return false;
    const provider = url.searchParams.get('provider') || 'current';
    const client = await modelProviders.getClient({ modelProviderId: provider });
    const write = request.method === 'POST';
    const body = write ? await readJson(request) : null;
    if (isSkill) {
      const providedEnabled = body?.enabled !== undefined;
      const providedPanelVisible = body?.panelVisible !== undefined;
      if (write && !providedEnabled && !providedPanelVisible)
        throw invalid('请选择助手可用或技能面板显示');
      if (write && providedEnabled && typeof body.enabled !== 'boolean')
        throw invalid('助手可用设置无效');
      if (write && providedPanelVisible && typeof body.panelVisible !== 'boolean')
        throw invalid('技能面板显示设置无效');
      let list = await skills(client, projectRoot, write || url.searchParams.has('refresh'));
      if (write) {
        const skill = list.skills.find(item => item.path === body.path && item.name === body.name);
        if (!skill) throw invalid('技能目录已变化，请刷新');
        if (providedEnabled) {
          await client.request('skills/config/write', { path: skill.path, enabled: body.enabled });
          list = await skills(client, projectRoot, true);
          if (list.skills.find(item => item.path === skill.path)?.enabled !== body.enabled)
            throw Error('Codex 未应用该技能设置');
        }
        if (providedPanelVisible) {
          await skillPreferences.setPanelVisible(provider, skill.name, body.panelVisible);
        }
      }
      const items = await skillPreferences.listWithVisibility(provider, list.skills);
      sendJson(response, {
        errors: list.errors.length,
        items: items.map(({ name, path, enabled, panelVisible, description }) =>
          ({ name, path, enabled, panelVisible, description })),
      });
    } else {
      if (write && typeof body?.enabled !== 'boolean') throw invalid('请选择开启或关闭');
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
