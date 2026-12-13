import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';

const hash = value => createHash('sha256').update(value).digest();
export const denied = () => Object.assign(Error('接入已撤销或未获授权'), { statusCode: 403 });
const empty = { grants: [], credential: null, allProjects: false, level: 'read' };
export const localActor = 'Codex-local';
export const actorName = actor => actor === 'owner' || actor === 'user' ? '我' : actor;
export async function localGrant(root) {
  const grant = await readJsonFile(path.join(root, 'runtime/local-mcp/grant.json'));
  if (!grant?.id || !Array.isArray(grant.projects) || !['read', 'work', 'repair'].includes(grant.level)) throw denied();
  return { actor: localActor, id: grant.id, level: grant.level, projects: grant.projects,
    allProjects: false, revision: hash(JSON.stringify(grant)).toString('hex') };
}
const validActor = actor => typeof actor === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(actor)
  && !['owner', 'user', 'system', 'muse', 'constructor', 'prototype', localActor.toLowerCase()].includes(actor.toLowerCase());
const visible = (state, actor) => {
  if (!validActor(actor)) throw denied();
  const entry = Object.hasOwn(state.assistants, actor) ? state.assistants[actor] : empty;
  return { actor, actors: Object.keys(state.assistants), revision: state.revision,
    projects: entry.grants, allProjects: !!entry.allProjects, level: entry.level, active: !!entry.credential };
};

export function externalAccess(projectRoot) {
  const file = path.join(projectRoot, 'runtime', 'external-assistant-access.json');
  let pending = Promise.resolve();
  const read = async () => {
    const saved = await readJsonFile(file, null);
    if (saved?.assistants) return saved;
    // Preserve the existing link and grants without upgrading its permissions.
    const legacy = saved ? { ...empty, ...saved, level: 'legacy' } : empty;
    return { revision: saved?.revision || 0, assistants: { '00': legacy } };
  };
  function mutate(revision, actor, change) {
    const operation = pending.then(async () => {
      const state = await read();
      if (state.revision !== revision) throw Object.assign(Error('授权状态已变化，请刷新后重试'), { statusCode: 409 });
      if (!validActor(actor)) throw denied();
      const [entry, result] = change(Object.hasOwn(state.assistants, actor) ? state.assistants[actor] : empty);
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
      return [{ ...entry, credential: { id: randomUUID(), digest: hash(secret).toString('hex') } }, { secret }];
    }),
    revoke: (revision, actor = '00') => mutate(revision, actor, () => [empty]),
    grant: (revision, ids, allowedIds, allProjects = false, actor = '00', level) => mutate(revision, actor, entry => {
      if (typeof allProjects !== 'boolean' || !Array.isArray(ids) || !ids.every(id => allowedIds.has(id))) throw denied();
      if (level !== undefined && !['read', 'work', 'repair'].includes(level)) throw denied();
      return [{ ...entry, allProjects, grants: [...new Set(ids)], level: level ?? entry.level }];
    }),
    async allows({ actor, credentialId, projectId, repair=false }) {
      if (actor === localActor) {
        const grant = await localGrant(projectRoot).catch(() => null);
        return !!grant && grant.id === credentialId && grant.projects.includes(projectId)
          && (grant.level === 'repair' || (!repair && grant.level === 'work'));
      }
      const entry = (await read()).assistants[actor];
      return !!credentialId && entry?.credential?.id === credentialId && (repair ? entry.level === 'repair' : entry.level !== 'read')
        && (entry.allProjects || entry.grants.includes(projectId));
    },
    async authorize(secret) {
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
