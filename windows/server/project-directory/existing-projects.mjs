import { topicWriter } from '../status-panel/topics.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLocalThreadIndex } from '../conversations/local-thread-index.mjs';
import { createAppServerClient } from '../execution/app-server-client.mjs';
import { createAppServerConversationStore } from '../conversations/app-server-conversation-store.mjs';
import { createProviderConversationStore } from '../conversations/provider-conversation-store.mjs';
import { createJsonlConversationStore } from '../conversations/jsonl-conversation-store.mjs';
import { createConversationService } from '../conversations/conversation-service.mjs';
import { createModelProviderService } from '../models/model-provider-service.mjs';
import { readCurrentApiConfiguration } from '../models/current-api-configuration.mjs';

const installationRoot = process.env.NEGUS_INSTALL_ROOT || fileURLToPath(new URL('../../../', import.meta.url));
const readJson = async (file, fallback) => {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
};
export async function existingProjects(currentRoot) {
  if (path.resolve(currentRoot) === path.resolve(installationRoot)) return [];
  const state = await readJson(path.join(installationRoot, 'runtime/project-identities.json'), { projects: [] });
  return state.projects.filter(project => project.kind === 'personal' && project.root && project.root !== currentRoot)
    .map(project => ({ key: project.key, name: project.name, root: project.root, provider: project.provider || 'codex', kind: project.kind }));
}

// Keep original histories and provider routes in their owning stores; never copy or recreate a chat.
export function combineConversations(current, previous, previousIds) {
  const currentIds = new Set();
  const select = id => !currentIds.has(id) && previousIds.has(id) ? previous : current;
  const result = { ...current,
    listSessions: async (...args) => {
      const [recent, older] = await Promise.all([current.listSessions(...args), previous.listSessions(...args)]);
      for (const item of recent) currentIds.add(item.threadId);
      for (const item of older) previousIds.add(item.threadId);
      return [...new Map([...older, ...recent].map(item => [item.threadId, item])).values()]
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    },
    searchThreads: async (...args) => {
      const results = await Promise.allSettled([current.searchThreads(...args), previous.searchThreads(...args)]);
      const matches = new Set();
      let failed = 0;
      for (const result of results) {
        if (result.status === 'rejected') { failed++; continue; }
        failed += result.value.failed;
        for (const id of result.value.matches) matches.add(id);
      }
      return { matches, failed };
    },
    close: () => { current.close(); previous.close(); },
  };
  for (const method of Object.keys(current)) {
    if (['listSessions', 'searchThreads', 'createSession', 'listModels', 'close'].includes(method) || typeof current[method] !== 'function') continue;
    result[method] = async (id, ...args) => {
      const owner = select(id);
      const value = await owner[method](id, ...args);
      if (owner === previous) {
        const createdId = ['createFromProvider', 'createCopy'].includes(method) ? value?.session?.threadId : method === 'forkSession' ? value?.threadId : '';
        if (createdId) previousIds.add(createdId);
      }
      return value;
    };
  }
  return result;
}

export async function withExistingConversations(current, options) {
  const projects = await existingProjects(options.projectRoot);
  if (!projects.length) return current;
  const home = path.join(os.homedir(), '.codex');
  const routesFile = path.join(installationRoot, 'runtime/conversation-provider-routes.json');
  const routes = await readJson(routesFile, {});
  const previousIds = new Set(Object.keys(routes));
  const clients = createAppServerClient({ codexHome: home, workingDirectory: installationRoot, label: 'existing-projects' });
  const providers = createModelProviderService({ projectRoot: installationRoot, defaultClient: clients,
    currentApiConfiguration: () => readCurrentApiConfiguration(home) });
  const histories = new Map();
  let currentStore;
  const historyFor = id => {
    if (!histories.has(id)) histories.set(id, createJsonlConversationStore({
      sessionRoot: path.join(id === 'current' ? home : path.join(installationRoot, 'runtime/model-providers', id, 'codex-home'), 'sessions'),
      projectRoot: installationRoot, projectRoots: projects.map(project => project.root), registerMedia: options.registerMedia,
      onChange: options.onSessionListChanged ? event => options.onSessionListChanged(event.threadId) : () => {},
    }));
    return histories.get(id);
  };
  const listHistory = async (...args) => {
    const savedRoutes = await readJson(routesFile, {});
    const ids = new Set(['current', ...Object.values(savedRoutes).map(route => route.providerId).filter(Boolean)]);
    const hidden = new Set(Object.values(savedRoutes).flatMap(route => (route.historySegments || []).map(segment => segment.threadId)));
    const publicByNative = new Map(Object.entries(savedRoutes).filter(([, route]) => route.nativeThreadId).map(([id, route]) => [route.nativeThreadId, id]));
    const lists = await Promise.all([...ids].map(id => historyFor(id).listSessions(...args)));
    const nativeSessions = currentStore ? await currentStore.summarizeThreads(await readLocalThreadIndex(home, projects.map(project => project.root), args[1]), ...args) : [];
    const sessions = new Map([...lists.flat(), ...nativeSessions].filter(session => !hidden.has(session.threadId)).map(session => {
      const id = publicByNative.get(session.threadId) || session.threadId;
      return [id, { ...session, threadId: id }];
    }));
    for (const [id, route] of Object.entries(savedRoutes)) {
      const session = sessions.get(id) || route.summary;
      if (!session || Boolean(session.archived) !== Boolean(args[1])) continue;
      sessions.set(id, { ...session, title: route.manualTitle || session.title, createdBy: route.createdBy || session.createdBy,
        creatorName: route.creatorName || session.creatorName,
        cwd: session.cwd || route.resumeInfo?.cwd,
        modelProviderId: route.pendingProviderId || route.providerId || 'current' });
    }
    for (const id of sessions.keys()) previousIds.add(id);
    return [...sessions.values()];
  };
  await Promise.all([listHistory('all', false), listHistory('all', true)]);
  const topics = topicWriter(installationRoot, options.onTopicChanged);
  const makeStore = (client, id) => createAppServerConversationStore({ ...options, client,
    projectRoot: installationRoot, projectRoots: projects.map(project => project.root),
    topicRecords: topics, publicThreadIdForNative: id => native.publicThreadIdForNative(id),
    threadRuntimeOptions: async () => null,
    autoTitleStateFile: path.join(installationRoot, 'runtime/conversation-display-titles.json'),
    historyFallback: (...args) => historyFor(id).findSession(...args),
    onProtocolMessage: event => {
      event = native.publicProtocolMessage(event);
      if (!event) return;
      options.onProtocolMessage?.(event);
      void native.handleProtocolMessage(event);
    },
  });
  currentStore = makeStore(clients, 'current');
  const native = createProviderConversationStore({ current: currentStore, providers, historyFor, stateFile: routesFile, createStore: makeStore });
  const service = createConversationService({ primary: native, fallback: {
    listSessions: listHistory,
    findSession: async (...args) => {
      for (const history of histories.values()) { const session = await history.findSession(...args); if (session) return session; }
      return null;
    }, close: () => { for (const history of histories.values()) history.close(); providers.close(); },
  } });
  // Provider histories stay local during listing; only opening a chat starts that provider.
  return combineConversations(current, { ...service, listSessions: listHistory }, previousIds);
}
