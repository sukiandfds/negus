import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';

export const defaultPanelSkillNames = Object.freeze([
  'social-link-notes',
  'negus-image',
  'idle-process-cleanup',
  'skill-creator',
  'skill-installer',
]);

const invalid = message => Object.assign(new Error(message), { statusCode: 400 });
const unreadable = message => Object.assign(new Error(message), { statusCode: 500 });
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const validKey = (value, label) => {
  if (typeof value !== 'string' || !value || value.length > 240 || /[\r\n\0]/u.test(value))
    throw invalid(`${label}无效`);
  return value;
};

const normalize = (value, file) => {
  if (value == null) return { version: 1, providers: {} };
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.providers))
    throw unreadable(`技能面板偏好文件格式错误，请检查 ${file}`);
  const providers = Object.create(null);
  for (const [provider, entries] of Object.entries(value.providers)) {
    if (!isRecord(entries)) throw unreadable(`技能面板偏好文件格式错误，请检查 ${file}`);
    const overrides = Object.create(null);
    for (const [name, panelVisible] of Object.entries(entries)) {
      if (typeof panelVisible !== 'boolean')
        throw unreadable(`技能面板偏好文件格式错误，请检查 ${file}`);
      overrides[name] = panelVisible;
    }
    providers[provider] = overrides;
  }
  return { version: 1, providers };
};

export function createCodexSkillPreferencesStore(file) {
  const defaults = new Set(defaultPanelSkillNames);
  let pending = Promise.resolve();

  const readState = async () => {
    await pending;
    try {
      return normalize(await readJsonFile(file, null), file);
    } catch (error) {
      if (error?.statusCode === 500) throw error;
      throw unreadable(`技能面板偏好读取失败，请检查 ${file}`);
    }
  };

  const listWithVisibility = async (provider, skills) => {
    const safeProvider = validKey(provider, 'Codex 环境');
    const state = await readState();
    const overrides = Object.hasOwn(state.providers, safeProvider) ? state.providers[safeProvider] : {};
    return skills.map(skill => {
      const name = validKey(skill.name, '技能名称');
      return {
        ...skill,
        panelVisible: Object.hasOwn(overrides, name) ? overrides[name] : defaults.has(name),
      };
    });
  };

  const setPanelVisible = (provider, name, panelVisible) => {
    const safeProvider = validKey(provider, 'Codex 环境');
    const safeName = validKey(name, '技能名称');
    if (typeof panelVisible !== 'boolean') throw invalid('请选择是否在技能面板显示');
    const operation = pending.then(async () => {
      let state;
      try {
        state = normalize(await readJsonFile(file, null), file);
      } catch (error) {
        if (error?.statusCode === 500) throw error;
        throw unreadable(`技能面板偏好读取失败，请检查 ${file}`);
      }
      const current = Object.hasOwn(state.providers, safeProvider) ? state.providers[safeProvider] : {};
      await writeJsonFileAtomic(file, {
        version: 1,
        providers: {
          ...state.providers,
          [safeProvider]: { ...current, [safeName]: panelVisible },
        },
      }, { space: 2, mode: 0o600 });
      return panelVisible;
    });
    pending = operation.catch(() => {});
    return operation;
  };

  return { listWithVisibility, setPanelVisible };
}
