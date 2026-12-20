import { isReasoningEffort } from "./reasoning-efforts.mjs";
import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';

const EMPTY_DEFAULTS = { providerId: '', model: '', effort: '', archivedProviderIds: [] };

export const createModelDefaultsStore = (file) => {
  let writes = Promise.resolve();
  const normalize = async (input = {}) => {
    let providerId = String(input.providerId || '').trim();
    let model = String(input.model || '').trim();
    let effort = String(input.effort || '').trim();
    let archivedProviderIds = Array.isArray(input.archivedProviderIds) ? input.archivedProviderIds : [];
    if (providerId.length > 100 || model.length > 240 || !isReasoningEffort(effort)
      || (providerId && !model)) throw Object.assign(new Error('设为默认前请选择默认模型'), { statusCode: 400 });
    return { providerId, model, effort, archivedProviderIds: [...new Set(archivedProviderIds.filter(id => typeof id === 'string'))] };
  };
  const read = async () => {
    await writes;
    return normalize(await readJsonFile(file, EMPTY_DEFAULTS));
  };
  const enqueue = operation => {
    const task = writes.then(operation);
    writes = task.catch(() => {});
    return task;
  };
  const persist = async input => {
    const value = await normalize(input);
    await writeJsonFileAtomic(file, value, { space: 0, trailingNewline: false, mode: 0o600 });
    return value;
  };
  const save = (input, { selectionOnly = false, ifProvider } = {}) => enqueue(async () => {
    const previous = selectionOnly || ifProvider ? await readJsonFile(file, EMPTY_DEFAULTS) : EMPTY_DEFAULTS;
    if (ifProvider && previous.providerId !== ifProvider) return normalize(previous);
    return persist(selectionOnly ? { ...input, archivedProviderIds: previous.archivedProviderIds || [] } : input);
  });
  // Order channel edits and explicit selections together, including the SQLite write.
  const saveChannel = commit => enqueue(async () => {
    const { changedModel, ...result } = await commit();
    if (!changedModel) return result;
    try {
      const previous = await readJsonFile(file, EMPTY_DEFAULTS);
      if (previous.providerId !== 'ccswitch_' + result.id) return result;
      const defaults = await persist({ ...previous, model: previous.providerId + '::' + changedModel });
      return { ...result, defaults };
    } catch {
      return { ...result, defaultsSyncFailed: true };
    }
  });
  return { read, save, saveChannel };
};
