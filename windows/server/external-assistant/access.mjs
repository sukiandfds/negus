import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';

const hash = value => createHash('sha256').update(value).digest();
export const denied = () => Object.assign(Error('接入已失效或对象不可用'), { statusCode: 403 });
const empty = { credential: null };
export const localActor = 'Codex-local';
export const actorName = actor => actor === 'owner' || actor === 'user' ? '我' : actor;
export async function localIdentity(root) {
  const saved = await readJsonFile(path.join(root, 'runtime/local-mcp/grant.json'));
  if (!saved?.id) throw denied();
  const identity = { actor: localActor, id: saved.id };
  return { ...identity, revision: hash(JSON.stringify(identity)).toString('hex') };
}
const validActor = actor => typeof actor === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(actor)
  && !['owner', 'user', 'system', 'muse', 'constructor', 'prototype', localActor.toLowerCase()].includes(actor.toLowerCase());
const visible = (state, actor) => {
  if (!validActor(actor)) throw denied();
  const entry = Object.hasOwn(state.assistants, actor) ? state.assistants[actor] : empty;
  return { actor, actors: Object.keys(state.assistants), revision: state.revision, active: !!entry.credential };
};

export function externalAccess(projectRoot) {
  const file = path.join(projectRoot, 'runtime', 'external-assistant-access.json');
  let pending = Promise.resolve();
  const read = async () => {
    const saved = await readJsonFile(file, null);
    if (saved?.assistants) {
      const assistants = Object.fromEntries(Object.entries(saved.assistants).map(([actor, entry]) => [
        actor, { credential: entry?.credential || null },
      ]));
      return { ...saved, assistants };
    }
    // Older installations stored the original connection at the top level.
    return { revision: saved?.revision || 0, assistants: saved?.credential ? { '00': { credential: saved.credential } } : {} };
  };
  function mutate(revision, actor, change) {
    const operation = pending.then(async () => {
      const state = await read();
      if (state.revision !== revision) throw Object.assign(Error('接入状态已变化，请刷新后重试'), { statusCode: 409 });
      if (!validActor(actor)) throw denied();
      const current = Object.hasOwn(state.assistants, actor) ? state.assistants[actor] : empty;
      const [entry, result] = change(current);
      if (entry === current) return { ...visible(state, actor), ...result };
      state.assistants[actor] = entry;
      state.revision++;
      await writeJsonFileAtomic(file, state, { mode: 0o600 });
      return { ...visible(state, actor), ...result };
    });
    pending = operation.catch(() => {});
    return operation;
  }
  return {
    status: async (actor = '00') => visible(await read(), actor),
    issue: (revision, actor = '00') => mutate(revision, actor, entry => {
      if (entry.credential) throw Object.assign(Error('请先撤销现有令牌'), { statusCode: 409 });
      const secret = randomBytes(32).toString('base64url');
      return [{ credential: { id: randomUUID(), digest: hash(secret).toString('hex') } }, { secret }];
    }),
    revoke: (revision, actor = '00') => mutate(revision, actor, () => [empty]),
    async identify(secret) {
      if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) throw denied();
      const state = await read();
      const digest = hash(secret);
      for (const [actor, entry] of Object.entries(state.assistants)) {
        if (entry.credential && timingSafeEqual(digest, Buffer.from(entry.credential.digest, 'hex'))) {
          return { ...visible(state, actor), id: entry.credential.id };
        }
      }
      throw denied();
    },
  };
}
