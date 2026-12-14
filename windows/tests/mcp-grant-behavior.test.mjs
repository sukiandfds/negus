import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { externalAccess } from '../server/external-assistant/access.mjs';
import { externalMessages } from '../server/external-assistant/messages.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenLocalMcp } from '../server/external-assistant/local.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { createConversationHistoryRoutes } from '../server/conversations/routes/conversation-history-routes.mjs';
import { createConversationInteractionRoutes } from '../server/conversations/routes/conversation-interaction-routes.mjs';
import { createConversationMessageRoutes } from '../server/conversations/routes/conversation-message-routes.mjs';
import { createConversationSettingsRoutes } from '../server/conversations/routes/conversation-settings-routes.mjs';
import { createSubmissionStore } from '../server/conversations/submission-store.mjs';
import { createFollowUpQueueService } from '../server/follow-up-queue/follow-up-queue-service.mjs';
import { createFollowUpQueueRoutes } from '../server/follow-up-queue/routes.mjs';
import { createWorkspaceRoutes } from '../server/desktop/workspace.mjs';
import { readDesktopAutomations } from '../server/desktop/desktop-automations.mjs';
import { statusPanelRoute } from '../server/status-panel/route.mjs';
import { createGroupRoomDirectory } from '../server/group-chat/group-room-directory.mjs';
import { registerGroupRooms } from '../server/group-chat/rooms.mjs';
import { createGroupRoutes } from '../server/group-chat/routes.mjs';
import { createManagementRoutes } from '../server/project-management/routes.mjs';
import { createMediaService } from '../server/media/media-service.mjs';
import { createMediaRoutes } from '../server/media/routes.mjs';
import { createOngoingDot } from '../server/dot/ongoing.mjs';
import { createDotRoutes } from '../server/dot/routes.mjs';
import { assistantTaskOperations, checkAssistantGrant } from '../server/tasks/assistant-work.mjs';
import { createTaskKernel } from '../server/tasks/task-kernel.mjs';
import { createTaskRoutes } from '../server/tasks/task-routes.mjs';
import { createConnectionRoutes } from '../server/connections/routes.mjs';
import { sendJson } from '../server/http/request-utils.mjs';

const compose = (...routes) => async (...args) => {
  for (const route of routes) if (await route(...args)) return true;
  return false;
};

test('existing access, scoped diagnostics and schedule readback through real MCP and webpage handlers', { timeout: 15000 }, async t => {
  const root = await mkdtemp(path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'negus-grants-'));
  const cleanups = [];
  t.after(async () => {
    for (const close of cleanups.reverse()) await close();
    await rm(root, { recursive: true, force: true });
  });
  const runtime = path.join(root, 'runtime');
  const stateFile = path.join(runtime, 'external-assistant-access.json');
  const webIdentity = 'fixture-owner';
  const actor = 'external-fixture';
  const actorKey = 'external:' + actor;
  const secret = randomBytes(32).toString('base64url');
  const credential = { id: 'fixture-grant', digest: createHash('sha256').update(secret).digest('hex') };
  const legacy = { grants: ['work', 'also'], level: 'legacy', credential };
  const otherConnections = ['read', 'work', 'repair', undefined].map((level, index) => {
    const secret = randomBytes(32).toString('base64url');
    return { actor: 'fixture-' + index, secret, saved: { grants: legacy.grants, level,
      credential: { id: 'existing-' + index, digest: createHash('sha256').update(secret).digest('hex') } } };
  });
  await mkdir(runtime);
  await writeFile(stateFile, JSON.stringify({ revision: 0, assistants: { [actor]: legacy,
    ...Object.fromEntries(otherConnections.map(c => [c.actor, c.saved])) } }));
  const access = externalAccess(root);
  const sessions = new Map([
    ['thread-a', { threadId: 'thread-a', title: 'Before', model: 'before', cwd: root, messages: [] }],
    ['thread-b', { threadId: 'thread-b', cwd: path.join(root, 'also'), messages: [] }],
    ['thread-private', { threadId: 'thread-private', cwd: path.join(root, 'private'), messages: [] }],
  ]);
  const directory = { list: async () => ({ projects: [['work', root], ['also', path.join(root, 'also')], ['private', path.join(root, 'private')]]
    .map(([projectId, cwd]) => ({ projectId, name: projectId, root: cwd, kind: 'personal', agentIds: ['fixture-employee'],
      conversations: [...sessions.values()].filter(row => row.cwd === cwd && !row.archived) })) }) };
  const goals = new Map();
  const selection = id => ({ model: sessions.get(id).model, modelProviderId: 'current', reasoningEffort: '' });
  const execution = { getStatus: () => ({ active: false }) };
  const conversations = {
    listModels: async () => [{ model: 'fixture-model', modelProviderId: 'current' }],
    createSession: async (model, cwd, provider, creator) => {
      const threadId = 'fixture-created';
      const session = { threadId, model, cwd, title: 'New isolated conversation', ...creator, messages: [] };
      sessions.set(threadId, session);
      return session;
    },
    getModelSelection: async id => ({ current: selection(id), next: selection(id) }),
    updateModel: async (id, model) => Object.assign(sessions.get(id), { model }),
    renameSession: async (id, title) => Object.assign(sessions.get(id), { title }),
    archiveSession: async id => Object.assign(sessions.get(id), { archived: true }),
    listSessions: async (_, archived) => [...sessions.values()].filter(row => Boolean(row.archived) === archived),
    findSession: async id => structuredClone(sessions.get(id)),
    getGoal: async id => ({ goal: goals.get(id) || null }),
    setGoal: async (id, goal) => { goals.set(id, goal); return { goal }; },
    sendMessage: async (id, text, _, submissionId) => {
      const messages = sessions.get(id).messages;
      const replyId = messages.length ? 'fixture-reply-' + submissionId : 'fixture-reply';
      messages.push({ id: submissionId, submissionId, role: 'user', text, turnId: 'fixture-turn' },
        { id: replyId, role: 'assistant', text: 'isolated result', turnId: 'fixture-turn', phase: 'final_answer' });
      return { turnId: 'fixture-turn', status: 'completed' };
    },
  };
  const submissionStore = createSubmissionStore();
  const museMessages = externalMessages(root, { directory: () => directory, submissions: submissionStore });
  const media = createMediaService({ uploadRoot: path.join(runtime, 'uploads') });
  const publishThreadEvent = () => {};
  const followUpQueue = createFollowUpQueueService({ stateFile: path.join(runtime, 'queue.json'),
    submissionStore, museMessages, execution, conversations, media, publishThreadEvent, sourceActorFor: museMessages.actorFor });
  cleanups.push(() => followUpQueue.close());
  const queueRoutes = createFollowUpQueueRoutes({ queue: followUpQueue, media, museMessages });
  const workspaceRoutes = createWorkspaceRoutes(root);
  const roomDirectory = createGroupRoomDirectory({ rooms: [] });
  const multiAgentDirectory = new Map();
  await registerGroupRooms({ stateRoot: path.join(runtime, 'rooms'), roomDirectory, services: multiAgentDirectory,
    projects: () => [{ projectId: 'work', name: 'Fixture' }], employees: () => [{ id: 'fixture-employee', name: 'Fixture employee' }],
    createServiceOptions: () => ({ projectRoot: root }), broadcast() {} });
  cleanups.push(async () => {
    for (const service of multiAgentDirectory.values()) await service.close();
    await roomDirectory.close();
  });
  const groupRoutes = createGroupRoutes({ roomDirectory, multiAgentDirectory });
  const modelProviders = { modelEvents: { record: async () => {} } };
  const base = { projectRoot: root, conversations, execution, followUpQueue, submissionStore, media, museMessages,
    modelProviders, roomDirectory, publishThreadEvent, isEmployeeDirectBinding: () => false,
    authorizeAgentThread: async () => null, publicAttachment: f => f, sessionSource: () => conversations,
    readOrdinarySession: conversations.findSession };
  const home = path.join(root, 'scheduler');
  await mkdir(path.join(home, 'sqlite'), { recursive: true });
  const db = new DatabaseSync(path.join(home, 'sqlite', 'codex.db'));
  db.exec(`CREATE TABLE automations(id TEXT,name TEXT,status TEXT,rrule TEXT,next_run_at INTEGER,last_run_at INTEGER,kind TEXT,target_thread_id TEXT,notification_policy TEXT);
    CREATE TABLE automation_runs(thread_id TEXT,automation_id TEXT,status TEXT,created_at INTEGER,updated_at INTEGER);`);
  cleanups.push(() => db.close());
  let automationHome = home;
  const readAutomations = () => readDesktopAutomations({ codexHome: automationHome });
  const conversationRoutes = compose(createConversationHistoryRoutes(base), createConversationInteractionRoutes(base),
    createConversationMessageRoutes(base), createConversationSettingsRoutes(base), statusPanelRoute({ ...base, readAutomations }));
  const connection = { status: async () => ({ connected: false }), tools: () => assert.fail('external discovery touched Cloudflare') };
  const terminalSignals = new Map();
  const signal = (event, id) => {
    const key = event + ':' + id;
    if (!terminalSignals.has(key)) terminalSignals.set(key, Promise.withResolvers());
    return terminalSignals.get(key);
  };
  const kernel = await createTaskKernel({
    stateFile: path.join(runtime, 'test-tasks.json'),
    log: event => {
      if (event.event === 'task_terminal') signal(event.event, event.taskId).resolve();
      if (['task_delivery_failed', 'task_result_delivered'].includes(event.event)) signal(event.event, event.deliveryId).resolve();
    },
    runtime: { async execute(task, controls) {
      assert.equal(await checkAssistantGrant(root, task.source), true);
      await controls.checkpoint({ threadId: 'isolated-task-thread', turnId: 'isolated-task-turn' });
      return { status: 'completed', text: 'isolated task result' };
    } }, deliver: async ({ task, attempts }) => {
      if (task.source.action === 'repair_task_create' && attempts === 1) throw Error('isolated first delivery failure');
      return { id: 'isolated-delivery' };
    },
  });
  cleanups.push(() => kernel.close());
  const oldTask = (id, owner) => ({ id, state: 'running', workProjectId: 'work',
    source: { kind: 'assistant', actor: { id: owner }, credentialId: credential.id } });
  const previous = [oldTask('own-old', actorKey), oldTask('another', 'external:other')];
  const tasks = { ...assistantTaskOperations({ kernel, projectRoot: root }), tasks: () => [...previous, ...kernel.list()],
    taskById: id => previous.find(task => task.id === id) || kernel.get(id), deliveries: kernel.deliveries,
    retryDelivery: kernel.retryDelivery,
    cancelTask: async id => Object.assign(previous.find(task => task.id === id), { state: 'interrupted' }),
    setDotExecutor() {} };
  const ongoingDot = await createOngoingDot({ projectRoot: root, directory, tasks, execution, media, museMessages,
    roomDirectory, multiAgentDirectory });
  cleanups.push(() => ongoingDot.close());
  const external = externalRoutes({ ...base, directory, multiAgentDirectory, tasks, conversationRoutes, queueRoutes,
    workspaceRoutes, ongoingDot, schedules: readAutomations, connection,
    ownerOptions: { configured: webIdentity, request: async () => Response.json({
      user: { id: webIdentity, email: 'fixture@example.test', emailVerified: true },
    }) } });
  const webpage = compose(external.admin, conversationRoutes, queueRoutes, workspaceRoutes, groupRoutes, createMediaRoutes(media),
    createManagementRoutes({ directory, projectRoot: root }), createDotRoutes(null, ongoingDot),
    createTaskRoutes({ roomDirectory, multiAgentDirectory, agentTasks: tasks, employeeProjectDirectory: directory }),
    createConnectionRoutes({ connection }));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/mcp/muse') await external.mcp(req, res, url);
      else if (!await webpage(req, res, url)) sendJson(res, {}, 404);
    } catch (error) { sendJson(res, { error: error.message }, error.statusCode || 500); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanups.push(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const web = (url, body, cookie) => fetch(origin + url, body && { method: 'POST',
    headers: { origin, cookie: cookie || '', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const get = async url => {
    const response = await web(url);
    assert.ok(response.ok, url);
    return response.json();
  };
  const login = await web('/api/external-assistant', { action: 'login', email: 'fixture@example.test', code: '123456' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const manage = async body => {
    const response = await web('/api/external-assistant', { actor, ...body }, cookie);
    assert.ok(response.ok, await response.clone().text());
    return response.json();
  };
  const connect = async transport => {
    const client = new Client({ name: 'grant-fixture', version: '1' });
    cleanups.push(() => client.close());
    await client.connect(transport);
    return client;
  };
  const connectHttp = (endpoint, authorization) => connect(new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { authorization } },
  }));
  const endpoint = origin + '/mcp/muse';
  const client = await connectHttp(endpoint, 'Bearer ' + secret);
  const withoutConnection = await fetch(endpoint);
  assert.equal(withoutConnection.status, 403);
  const invoke = client => async (name, args, isError = false) => {
    const response = await client.callTool({ name, arguments: args });
    assert.equal(Boolean(response.isError), isError, name + ': ' + response.content[0].text);
    return JSON.parse(response.content[0].text);
  };
  await assert.rejects(tasks.createAssistantTask({
    source: { kind: 'assistant', actor: { id: actorKey }, credentialId: credential.id, projectId: 'private' },
  }), { statusCode: 403, auditReason: 'task_enqueue_access_denied' });
  const call = invoke(client);
  const catalog = (await client.listTools()).tools;
  assert.ok(catalog.length);
  assert.ok(catalog.every(tool => !/^\[(?:原有权限|只读|派活|修复)\]/.test(tool.description)));
  assert.equal(catalog.find(tool => tool.name === 'task_get').annotations.readOnlyHint, true);
  assert.equal(catalog.find(tool => tool.name === 'task_create').annotations.readOnlyHint, false);
  const project = { project: 'work' }, thread = { ...project, thread: 'thread-a' };
  for (const [name, fields, reason] of [
    ['task_create', { brief: 'check', source: 'thread-b' }, 'source_invalid'],
    ['task_create', { brief: 'check', employee: 'unknown' }, 'employee_invalid'],
    ['conversation_rename', { title: 'check', thread: 'thread-b' }, 'thread_scope'],
  ]) {
    const failure = await call(name, { ...project, ...fields, requestId: reason }, true);
    const { events } = await call('external_activity_list', project);
    assert.ok(events.some(row => row.callId === failure.callId && row.reason === reason));
  }
  const attachment = { name: 'fixture.txt', mimeType: 'text/plain', base64: Buffer.from('fixture bytes').toString('base64') };
  const changes = [
    ['conversation_rename', { ...thread, title: 'After' }],
    ['goal_set', { ...thread, objective: 'Verify isolated goal' }],
    ['queue_add', { ...thread, text: 'Held command', held: true }],
    ['conversation_archive_set', { ...project, thread: 'fixture-created', archived: true }],
    ['room_create', { ...project, name: 'Fixture room', members: ['fixture-employee'] }],
    ['project_draft_create', { ...project, content: 'Create isolated draft' }],
    ['file_upload', { ...project, attachment }],
    ['workspace_preference_set', { ...project, key: 'expanded', value: ['fixture-row'], revision: 0 }],
    ['dot_ongoing_create', { ...thread, goal: 'Verify ongoing item', startsAt: '2099-01-01T00:00:00Z' }],
    ['task_create', { ...project, source: 'thread-a', brief: 'Run isolated executor' }],
  ].map(([name, args]) => [name, { ...args, requestId: 'test-' + name }]);
  assert.equal(await access.allows({ actor, projectId: 'work', credentialId: credential.id, action: 'message_submit' }), true);
  const created = await call('conversation_create', { ...project, model: 'fixture-model', modelProviderId: 'current' });
  assert.equal(created.creatorName, actor);
  await call('conversation_model_set', { ...thread, model: 'fixture-model', modelProviderId: 'current' });
  assert.equal((await call('conversation_model_get', thread)).current.model, 'fixture-model');
  const message = await call('message_submit', { ...thread, submissionId: 'legacy-message', text: 'Legacy kept' });
  assert.equal((await call('submission_get', { ...thread, submissionId: message.submissionId })).turnId, 'fixture-turn');
  const history = await get('/api/session?threadId=thread-a');
  assert.equal(history.messages.find(row => row.id === 'fixture-reply').text, 'isolated result');
  await museMessages.checkSubmission('thread-a', message.submissionId, []);
  assert.equal((await call('task_stop', { ...project, task: 'own-old' })).task.state, 'interrupted');
  const results = new Map();
  for (const [name, args] of [changes.at(-1), ...changes.slice(0, -1)])
    results.set(name, await call(name, args));
  assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')).assistants[actor], legacy);

  const blind = '当前项目未授权此对象';
  const mismatch = await call('message_get', { ...thread, thread: 'thread-b', message: 'test' }, true);
  assert.match(mismatch.error, /另一已授权项目/);
  for (const hidden of ['thread-private', 'thread-unknown'])
    assert.equal((await call('message_get', { ...thread, thread: hidden, message: 'test' }, true)).error, blind);
  for (const [name, args] of [
    ['repair_diff', { ...project, task: 'missing' }], ['task_progress_list', { ...project, task: 'missing' }],
    ['topic_get', { ...thread, topic: 'missing' }], ['submission_get', { ...thread, submissionId: 'missing' }],
    ['message_get', { ...thread, message: 'missing' }], ['task_get', { ...project, task: 'missing' }],
    ['file_read', { ...project, file: 'missing' }], ['artifact_open', { ...project, artifact: 'missing' }],
  ]) assert.equal((await call(name, args, true)).error, blind, name);
  assert.match((await call('room_share_targets', project, true)).error, /请选择一个分享来源/);
  assert.match((await call('room_share_targets', { ...project, sourceRoom: 'sample' }, true)).error, /员工或消息编号/);
  assert.equal((await call('room_share_targets', { ...project, sourceRoom: 'sample', employee: 'fixture' }, true)).error, blind);
  assert.match((await call('list_tasks', {}, true)).error, /task_list/);
  assert.equal((await call('task_list', { ...project, task: 'own-old' })).tasks[0].state, 'interrupted');
  for (const name of ['cloudflare_status', 'cloudflare_discover'])
    assert.match((await call(name, {}, true)).error, /connection_status/);
  assert.equal((await get('/api/connections/cloudflare')).connected, false);
  assert.equal((await call('connection_status', project)).connected, false);

  const empty = await call('schedule_list', thread);
  assert.deepEqual([empty.schedules, empty.warnings], [[], []]);
  db.exec(`INSERT INTO automations VALUES ('local','Project schedule','ACTIVE','FREQ=DAILY',100,50,'cron','thread-a',NULL),
    ('foreign','Private schedule','ACTIVE','FREQ=DAILY',200,60,'cron','thread-private',NULL);
    INSERT INTO automation_runs VALUES ('thread-private','local','COMPLETED',15,16);`);
  const scheduled = await call('schedule_list', thread);
  const panel = await get('/api/session/status-panel?section=schedules&threadId=thread-a');
  assert.deepEqual(scheduled.schedules.map(({ id, runs }) => [id, runs]), panel.items.map(({ id, runs }) => [id, runs]));
  assert.deepEqual(scheduled.schedules.map(row => row.id), ['local']);
  assert.equal(scheduled.schedules[0].runs[0].threadId, undefined);
  assert.equal((await call('schedule_list', { ...thread, thread: 'thread-private' }, true)).error, blind);
  automationHome = path.join(root, 'missing-scheduler');
  assert.ok((await call('schedule_list', thread)).warnings.length);
  await mkdir(path.join(automationHome, 'sqlite'), { recursive: true });
  await writeFile(path.join(automationHome, 'sqlite', 'codex.db'), 'corrupt');
  assert.ok((await call('schedule_list', thread)).warnings.length);
  automationHome = home;

  assert.equal((await get('/api/session?threadId=thread-a')).title, 'After');
  assert.equal((await get('/api/session/goal?threadId=thread-a')).goal.objective, 'Verify isolated goal');
  assert.equal((await get('/api/session/queue?threadId=thread-a')).items[0].held, true);
  assert.equal((await get('/api/sessions?archived=1'))[0].threadId, created.threadId);
  const roomId = results.get('room_create').room.id;
  assert.equal((await get('/api/group/rooms')).rooms.find(row => row.id === roomId)?.name, 'Fixture room');
  const targetResponse = await web('/api/group/rooms', {
    projectId: 'work', name: 'Target room', requestId: 'browser-fixture-room', agentIds: ['fixture-employee'],
  });
  assert.equal(targetResponse.status, 201);
  const target = (await targetResponse.json()).room.id;
  const shareArgs = { ...project, sourceRoom: roomId, employee: 'fixture-employee' };
  const safeTargets = await call('room_share_targets', shareArgs);
  const pageTargets = await get('/api/group/share-targets?sourceRoomId=' + roomId + '&agentId=fixture-employee');
  assert.deepEqual(safeTargets.rooms.map(row => row.id), pageTargets.rooms.map(row => row.id));
  assert.equal(safeTargets.rooms[0].id, target);
  const draft = results.get('project_draft_create');
  assert.equal((await get('/api/project-management/page-drafts?projectId=work')).drafts.find(row => row.id === draft.id)?.creatorName, actor);
  const { file } = results.get('file_upload');
  assert.equal((await call('file_read', { ...project, file })).content, attachment.base64);
  assert.equal((await call('file_read', { project: 'also', file }, true)).error, blind);
  assert.equal(await (await web('/api/media/' + file)).text(), 'fixture bytes');
  assert.deepEqual((await get('/api/desktop/workspace?key=expanded&scope=work')).value, ['fixture-row']);
  assert.equal((await get('/api/dot/ongoing?project=work')).items[0].id, results.get('dot_ongoing_create').item.id);
  const verifyTask = async (receipt, run, name, receiptProject = project) => {
    assert.equal(receipt.startup.confirmed, true);
    const task = receipt.task.id;
    await signal('task_terminal', task).promise;
    const terminal = (await run('task_get', { ...receiptProject, task })).task;
    const web = (await get('/api/tasks?source=assistant')).tasks.find(row => row.id === task);
    assert.deepEqual([terminal.state, terminal.result, terminal.actor.name], ['completed', 'isolated task result', name]);
    assert.deepEqual([web.state, web.result, web.source.actor], [terminal.state, terminal.result, terminal.actor]);
    assert.equal(web.workProjectId, receiptProject.project);
  };
  await verifyTask(results.get('task_create'), call, actor);
  const oldSettingsClient = await manage({ action: 'grant', revision: 0, projects: ['work', 'also'], level: 'repair' });
  assert.equal(oldSettingsClient.revision, 0);
  assert.equal(oldSettingsClient.level, undefined);
  assert.equal(oldSettingsClient.permissionLevels, undefined);
  assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')).assistants[actor], legacy);
  assert.ok((await call('external_activity_list', project)).events.some(event => event.tool === 'task_create'
    && event.actor === actor && event.objectId === results.get('task_create').task.id));
  const createArgs = changes.at(-1)[1];
  let readConnection;
  for (const connection of otherConnections) {
    const run = invoke(await connectHttp(endpoint, 'Bearer ' + connection.secret));
    if (connection.saved.level === 'read') readConnection = run;
    await verifyTask(await run('task_create', createArgs), run, connection.actor);
  }
  const repair = await call('repair_task_create', { ...project, brief: 'Suggest an isolated repair', requestId: 'repair-suggestion' });
  await verifyTask(repair, call, actor);
  const diff = await call('repair_diff', { ...project, task: repair.task.id });
  assert.deepEqual([diff.proposal, diff.applyRequested], ['isolated task result', false]);
  const deliveryId = 'result:' + repair.task.id;
  await signal('task_delivery_failed', deliveryId).promise;
  const retryArgs = { ...project, task: repair.task.id };
  const failedDelivery = (await call('task_get', retryArgs)).task.delivery;
  assert.deepEqual([failedDelivery.state, failedDelivery.attempts], ['failed', 1]);
  await readConnection('task_redeliver', { ...retryArgs, requestId: 'retry-original-delivery' });
  await signal('task_result_delivered', deliveryId).promise;
  const retried = (await call('task_get', retryArgs)).task;
  assert.deepEqual([retried.state, retried.delivery.state, retried.delivery.attempts], ['completed', 'delivered', 2]);
  assert.equal(retried.actor.name, actor);
  if (process.getuid) {
    const socketDir = path.join(runtime, 'local-mcp');
    await mkdir(socketDir, { mode: 0o700 });
    const scripts = path.join(root, 'scripts');
    await mkdir(scripts);
    const bridge = path.join(scripts, 'negus-mcp.mjs');
    await Promise.all([
      copyFile(new URL('../../scripts/negus-mcp.mjs', import.meta.url), bridge),
      symlink(new URL('../../node_modules', import.meta.url), path.join(root, 'node_modules'), 'dir'),
      symlink(new URL('..', import.meta.url), path.join(root, 'windows'), 'dir'),
      writeFile(path.join(socketDir, 'grant.json'), JSON.stringify({ id: 'local-fixture', projects: ['work'], level: 'read' })),
      writeFile(path.join(runtime, 'negus-web-demo.json'), JSON.stringify({ pid: process.pid })),
    ]);
    const close = await listenLocalMcp(root, external.localServer);
    cleanups.push(close);
    const local = await connect(new StdioClientTransport({ command: process.execPath, args: [bridge] }));
    assert.deepEqual((await local.listTools()).tools, catalog);
    const run = invoke(local);
    await verifyTask(await run('task_create', createArgs), run, 'Codex-local');
    assert.equal((await run('task_create', { ...createArgs, project: 'also' }, true)).error, blind);
  }
  const runtimeMcp = await listenRuntimeMcp(external.runtimeServer);
  cleanups.push(() => runtimeMcp.close());
  const runtimeName = 'Negus 测试员工';
  const config = runtimeMcp.config('employee:fixture', () => ({
    actor: runtimeName, projects: ['work'], nativeTools: true, threadIds: ['thread-a'],
  }))['mcp_servers.negus'];
  const runBuiltIn = invoke(await connectHttp(config.url, config.http_headers.Authorization));
  await verifyTask(await runBuiltIn('task_create', createArgs), runBuiltIn, runtimeName);
  const dispatched = await runBuiltIn('message_submit', { ...thread, submissionId: 'runtime-msg', text: 'Fixture runtime sends' });
  await museMessages.checkSubmission('thread-a', dispatched.submissionId, []);
  assert.equal((await get('/api/session?threadId=thread-a')).messages
    .find(row => row.submissionId === dispatched.submissionId).authorName, runtimeName);
  assert.equal((await runBuiltIn('task_create', { ...createArgs, project: 'private' }, true)).error, blind);
  const worker = runtimeMcp.config('background:fixture', () => ({ actor: runtimeName, projects: ['work'],
    taskId: 'fixture-running', upstream: { actor, credentialId: credential.id } }))['mcp_servers.negus'];
  const runWorker = invoke(await connectHttp(worker.url, worker.http_headers.Authorization));
  assert.match((await runWorker('task_create', createArgs, true)).error, /后台执行者/);
  assert.match((await runWorker('dot_ongoing_create', { ...thread, goal: 'No recursive delegation',
    delegation: true, requestId: 'blocked-recursion' }, true)).error, /后台执行者/);
  const backgroundMessage = await runWorker('message_submit', { ...thread, submissionId: 'worker-msg', text: 'Fixture worker sends' });
  await museMessages.checkSubmission('thread-a', backgroundMessage.submissionId, []);
  assert.equal((await call('task_stop', { ...project, task: 'another' })).task.state, 'interrupted');
  assert.equal((await call('task_create', { ...changes.at(-1)[1], project: 'private' }, true)).error, blind);
  const forwardArgs = { ...thread, messages: ['fixture-reply'], targetProject: 'also', targetThread: 'thread-b',
    requestId: 'forward-approved' };
  const pending = await call('message_forward', forwardArgs);
  const approve = item => ({ action: 'review', kind: 'action', project: 'work',
    id: item.id, fingerprint: item.fingerprint, decision: 'approve' });
  assert.equal(pending.state, 'pending');
  assert.equal(sessions.get('thread-b').messages.length, 0);
  assert.equal((await web('/api/external-assistant', approve(pending))).status, 403);
  assert.equal((await manage(approve(pending))).execution.state, 'completed');
  assert.ok((await get('/api/session?threadId=thread-b')).messages.some(row =>
    row.role === 'user' && row.authorName === actor && row.text.includes('isolated result')));
  assert.equal((await call('message_forward', { ...forwardArgs, targetProject: 'private', targetThread: 'thread-private',
    requestId: 'forward-outside' }, true)).error, blind);
  const stale = await call('message_forward', { ...forwardArgs, requestId: 'forward-after-revoke' });
  const before = sessions.get('thread-b').messages.length;
  await manage({ action: 'revoke', revision: 0 });
  await assert.rejects(museMessages.checkSubmission('thread-a', backgroundMessage.submissionId, []), /接入已撤销/);
  assert.equal((await manage(approve(stale))).execution.state, 'failed');
  assert.equal(sessions.get('thread-b').messages.length, before);
  assert.equal(await access.allows({ actor, projectId: 'work', credentialId: credential.id, action: 'message_submit' }), false);
  await assert.rejects(() => client.callTool({ name: 'project_get', arguments: project }), /接入已撤销或未获授权/);
});
