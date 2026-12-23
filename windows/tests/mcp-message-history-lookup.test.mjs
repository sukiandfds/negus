import { createAgentConversationStore } from '../server/employees/agent-conversation-store.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import files from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { featureUsage } from '../server/http/feature-usage.mjs';
import { sendJson } from '../server/http/request-utils.mjs';
import { createJsonlConversationStore } from '../server/conversations/jsonl-conversation-store.mjs';
import { createEmployeeProjectDirectory } from '../server/project-directory/employee-project-directory.mjs';
import { createProviderConversationStore } from '../server/conversations/provider-conversation-store.mjs';
import { createConversationService } from '../server/conversations/conversation-service.mjs';
import { createConversationRoutes } from '../server/conversations/routes/conversation-routes.mjs';
import { createTaskAttribution } from '../server/tasks/task-attribution.mjs';
import { codexMessageId } from '../server/conversations/message-identity.mjs';
import { createMediaService } from '../server/media/media-service.mjs';
import { externalMessages } from '../server/external-assistant/messages.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { projectEvents } from '../server/external-assistant/project-events.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

const timestamp = '2026-12-01T10:00:00.000Z';
const later = '2026-12-01T10:00:03.000Z';
const event = (type, payload = {}, time = timestamp) => ({ timestamp: time, type: 'event_msg', payload: { type, ...payload } });
const lines = (...rows) => rows.map(row => JSON.stringify(row)).join('\r\n') + '\r\n';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVDsAAAAASUVORK5CYII=', 'base64');
function turn(index, { image, text = `第 ${index} 轮：${'正文'.repeat(100)}`, complete = true } = {}) {
  const turn_id = `turn-${index}`;
  return lines(event('task_started', { turn_id }),
    event('item_completed', { turn_id, item: { type: 'UserMessage', id: `input-${index}`, clientMessageId: `send-${index}` }, completed_at_ms: Date.parse(later) }),
    event('user_message', { id: `input-${index}`, message: text, ...(image && {local_images: [image]}) }),
    event('agent_message', { message: `回答 ${index}`, phase: 'final_answer' }),
    { timestamp, type: 'response_item', payload: { type: 'message', role: 'assistant', id: `reply-${index}`, content: [{ type: 'output_text', text: `回答 ${index}` }] } },
    ...(complete ? [event('task_complete', { turn_id })] : []));
}

test('cold and position-only reads through the webpage route and MCP share history and defer media', async t => {
  const projectRoot = await files.mkdtemp(path.join(os.tmpdir(), 'negus-history-lookup-'));
  const sessionRoot = path.join(projectRoot, 'sessions');
  const archive = path.join(projectRoot, 'archived_sessions');
  await Promise.all([files.mkdir(sessionRoot), files.mkdir(archive)]);
  const threadId = randomUUID();
  const fileName = `rollout-${threadId}.jsonl`;
  let file = path.join(sessionRoot, fileName);
  const image = path.join(projectRoot, 'source.png');
  await files.writeFile(image, png);
  const header = cwd => lines({ timestamp, type: 'session_meta', payload: { id: threadId, cwd } });
  const turns = Array.from({length: 800}, (_, index) => turn(index, index === 200 ? {image} : {}));
  await files.writeFile(file, header(projectRoot) + turns.join(''));
  const originalSize = (await files.stat(file)).size;
  const target = codexMessageId('turn-200', 'input-200');
  const reply = codexMessageId('turn-200', 'reply-200');

  const readRanges = [];
  const rawOpen = files.open;
  t.mock.method(files, 'open', async (...args) => {
    const handle = await rawOpen(...args);
    if (args[0] !== file) return handle;
    const read = handle.read.bind(handle);
    handle.read = async (buffer, offset, length, start) => {
      const result = await read(buffer, offset, length, start);
      if (result.bytesRead) readRanges.push([start, result.bytesRead]);
      return result;
    };
    return handle;
  });
  const parse = JSON.parse;
  let parsed = 0;
  t.mock.method(JSON, 'parse', (...args) => {
    const row = parse(...args);
    if (row?.type && row?.timestamp === timestamp && row?.payload || row?.type === 'event_msg' && row?.timestamp === later) parsed++;
    return row;
  });
  const originalMedia = createMediaService({ uploadRoot: path.join(projectRoot, 'uploads') });
  const media = { ...originalMedia };
  for (const method of ['resolveMany', 'register', 'displayImage', 'previewLinks', 'reference']) t.mock.method(media, method);
  for (const method of ['readFileSync', 'statSync', 'existsSync']) t.mock.method(fs, method);
  const mediaChecks = () => ['readFileSync', 'statSync', 'existsSync'].flatMap(method => fs[method].mock.calls)
    .filter(call => call.arguments[0] === image).length;
  const setup = () => createJsonlConversationStore({ sessionRoot, projectRoot, registerMedia: media.reference, onChange() {} });
  let store = setup();
  const bodyLookups = [];
  const primary = createProviderConversationStore({
    current: {close() {}}, providers: {}, stateFile: path.join(projectRoot, 'routes.json'),
    historyFor: () => ({
      findSession: (...args) => { bodyLookups.push(args); return store.findSession(...args); },
      getSessionResumeInfo: (...args) => store.getSessionResumeInfo(...args),
      listSessions: async () => [{threadId, cwd:projectRoot, title:'未命名会话'}],
    }),
  });
  const conversations = createConversationService({ primary,
    fallback: {listSessions: (...args) => store.listSessions(...args)} });
  const attribution = createTaskAttribution({ conversations, tasksForThread: () => [], original: { actorFor: (_thread, id) => id === 'send-200'
    ? { id: 'fixture-author', name: '历史作者' } : null } });
  const museMessages = externalMessages(projectRoot, { directory: () => directory });
  const directory = createEmployeeProjectDirectory({ project:'test', projectRoot, conversations, museMessages,
    projectIdentity: { list: () => [{kind:'business', projectId:'other', root:path.join(projectRoot,'other')}] },
  });
  const followUpQueue = { list: () => [] };
  let simulateLive = false;
  const execution = { completeSession(session, append) {
    if (simulateLive) assert.equal(append, false, 'a precise read must not append unrelated live rows');
    return simulateLive && append ? { ...session, messages: [...session.messages, { id:'unrelated-live', text:'进行中', role:'assistant' }] } : session;
  } };
  const conversationRoutes = createConversationRoutes({ projectRoot, conversations, followUpQueue, execution, media, museMessages, agentTasks: attribution });
  const usage = featureUsage(projectRoot);
  const server = createServer(async (req, res) => {
    try {
      const handled = await conversationRoutes(req, res, new URL(req.url, 'http://localhost'));
      if (!handled) sendJson(res, {}, 404);
    } catch (error) { sendJson(res, {error: error.message}, error.statusCode || 500); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const external = externalRoutes({ events: projectEvents(projectRoot, usage), usage, projectRoot, directory,
    conversations, museMessages, followUpQueue, conversationRoutes, media });
  const runtime = await listenRuntimeMcp(external.runtimeServer);
  const config = runtime.config('test-thread', () => ({ actor: 'Negus 助手', projects: ['test', 'other'] }))['mcp_servers.negus'];
  const client = new Client({ name: 'history-lookup-test', version: '1' });
  t.after(async () => {
    await client.close();
    await runtime.close();
    await new Promise(resolve => server.close(resolve));
    store.close();
    primary.close();
    usage.close();
    await files.rm(projectRoot, { recursive: true, force: true });
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(config.url), { requestInit:{headers: config.http_headers} }));
  assert.equal((await client.listTools()).tools.length, 49);
  const web = async (options = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/session?${new URLSearchParams({ threadId, ...options })}`);
    return { status: response.status, body: await response.json() };
  };
  const mcp = (action, args = {}) => client.callTool(toolCall(action,{project:'test', thread:threadId, message:target, ...args}));
  const resetStore = async () => {
    store.close();
    store = setup();
    await store.getSessionResumeInfo(threadId); // Only the existing header catalog, no body read.
    readRanges.length = 0;
    bodyLookups.length = 0;
    parsed = 0;
  };
  const recent = await web({limit: 5});
  assert.equal(recent.body.messages.length, 5);
  assert(!recent.body.messages.some(message => message.id === target));
  const indexRoot = path.join(projectRoot, 'runtime', 'conversation-index');
  const [indexName] = (await files.readdir(indexRoot)).filter(name => name.startsWith('messages-'));
  const index = path.join(indexRoot, indexName);
  await files.unlink(index);
  await resetStore();
  simulateLive = true;
  const begin = performance.now();
  const coldResponse = await web({messageId:target});
  const coldMs = performance.now() - begin;
  assert.equal(coldResponse.status, 200);
  assert.equal(coldResponse.body.messages.length, 1);
  const [cold] = coldResponse.body.messages;
  assert.equal(cold.id, target);
  assert.equal(cold.createdAt, later);
  assert.equal(cold.authorName, '历史作者');
  assert.equal(cold.turnStatus, 'completed');
  assert.deepEqual(readRanges, [[0, originalSize]]);
  assert.equal(parsed, 4801);
  const indexText = await files.readFile(index, 'utf8');
  assert(!indexText.includes('正文') && !indexText.includes(image));
  const coldEvents = parsed;

  await resetStore();
  const start = performance.now();
  const result = await mcp('message_get');
  const hotMs = performance.now() - start;
  assert(!result.isError, JSON.stringify(result));
  const { message } = result.structuredContent ?? JSON.parse(result.content[0].text);
  const attachment = cold.blocks.find(block => block.type === 'image').file;
  assert.deepEqual([message.id, message.turnId, message.text, message.createdAt, message.authorId, message.authorName],
    [cold.id, cold.turnId, cold.text, cold.createdAt, cold.authorId, cold.authorName]);
  assert.equal(message.turnStatus, cold.turnStatus);
  assert.equal(message.turnHasFinalAnswer, cold.turnHasFinalAnswer);
  assert.equal(message.attachments[0].id, attachment.id);
  const cursor = Buffer.byteLength(header(projectRoot) + turns.slice(0, 200).join(''));
  const length = Buffer.byteLength(turns[200]);
  assert.deepEqual(readRanges, [[cursor, length]]);
  assert.equal(parsed, 6);
  t.diagnostic(JSON.stringify({ first:{ bytes:originalSize, events:coldEvents, ms:Math.round(coldMs) }, indexed:{ start:cursor, bytes:length, events:parsed, ms:Math.round(hotMs) } }));
  assert.deepEqual(bodyLookups.map(([, , options]) => options.messageId), [target]);
  for (const action of ['web', 'message_markdown_get', 'message_copy']) {
    await resetStore();
    const response = action === 'web' ? await web({messageId:target}) : await mcp(action);
    if (action === 'web') assert.equal(response.body.messages[0].text, cold.text);
    else assert.equal(response.isError, undefined, JSON.stringify(response));
    assert.deepEqual(bodyLookups.map(([, , options]) => options.messageId), [target]);
    assert.deepEqual(readRanges, [[cursor, length]]);
    assert.equal(parsed, 6);
  }
  assert.equal((await web({messageId:reply})).body.messages[0].turnHasFinalAnswer, true);
  simulateLive = false;
  assert.equal(mediaChecks(), 0);
  for (const method of ['resolveMany', 'register', 'displayImage', 'previewLinks']) assert.equal(media[method].mock.callCount(), 0);
  const payload = result => result.structuredContent ?? JSON.parse(result.content[0].text);
  const readExport = async result => {
    assert(!result.isError, JSON.stringify(result));
    const read = await client.callTool(toolCall('file_read', { project:'test', file:payload(result).file }));
    assert(!read.isError, JSON.stringify(read));
    return Buffer.from(payload(read).content, 'base64');
  };
  const original = await mcp('message_file_get', {format:'original', requestId:randomUUID()});
  assert.deepEqual(await readExport(original), png);
  const webp = await readExport(await mcp('message_file_get', {format:'webp', requestId:randomUUID()}));
  assert.equal(webp.subarray(8,12).toString(), 'WEBP');
  assert.equal(media.resolveMany.mock.callCount(), 4);
  assert.equal(media.displayImage.mock.callCount(), 1);

  const unknown = 'codex:turn-200';
  assert.deepEqual((await web({messageId:unknown})).body.messages, []);
  assert.equal((await mcp('message_get', {message:unknown})).isError, true);
  await resetStore();
  assert.equal((await mcp('message_get', {project:'other'})).isError, undefined);
  await resetStore();
  await files.writeFile(index, '{损坏');
  assert.equal((await web({messageId:target})).body.messages[0].text, cold.text);
  assert.deepEqual(JSON.parse(await files.readFile(index,'utf8'))[0][4].length, 1600);

  // A new message arrives while its turn is still active; a cold parser has
  // no append proof, so it must rebuild positions before serving the old ID.
  const active = turn(800, {complete:false});
  await files.appendFile(file, active);
  await resetStore();
  const revisionBefore = JSON.parse(await files.readFile(index, 'utf8'))[0][2];
  assert.equal((await mcp('message_get')).isError, undefined);
  const afterAppendSize = originalSize + Buffer.byteLength(active);
  assert.deepEqual(readRanges, [[0, afterAppendSize]]);
  assert.equal(parsed, 4806);
  assert.notEqual(JSON.parse(await files.readFile(index, 'utf8'))[0][2], revisionBefore);
  t.diagnostic(JSON.stringify({ afterAppendCold:{ ranges:[...readRanges], events:parsed, rebuilt:true } }));
  await resetStore();
  assert.equal((await mcp('message_get')).isError, undefined);
  assert.deepEqual(readRanges, [[cursor,length]]);
  assert.equal(parsed, 6);

  // Same inode, larger replacement: invalidate the index and any prior parsed body.
  await web({limit:5});
  const originalTurn = turns[200];
  turns[200] = turn(200, {image, text: '已编辑并写入更长的历史'.repeat(200)});
  await files.writeFile(file, header(projectRoot) + turns.join('') + turn(800,{complete:false}));
  assert.match((await web({messageId:target})).body.messages[0].text, /^已编辑/);
  assert.equal((await web({messageId:codexMessageId('turn-800','input-800')})).body.messages[0].turnStatus, undefined);
  await web({limit:5});
  const terminal = lines(event('turn_aborted', {turn_id:'turn-800'}));
  const oldSize = (await files.stat(file)).size;
  await files.appendFile(file, terminal);
  readRanges.length = 0;
  parsed = 0;
  await web({limit:5});
  assert.equal(readRanges.reduce((total, [,size]) => total + size, 0), oldSize + Buffer.byteLength(terminal));
  assert.equal(parsed, 1);
  t.diagnostic(JSON.stringify({ cachedAppend:{ prefixBytes:oldSize, appendedBytes:Buffer.byteLength(terminal), events:parsed } })); // Existing parser incrementally applies the new terminal event.
  assert.equal((await web({messageId:codexMessageId('turn-800','input-800')})).body.messages[0].turnStatus, 'interrupted');
  turns[200] = originalTurn;
  await files.writeFile(file, header(projectRoot) + turns.join(''));
  assert.equal((await web({messageId:target})).body.messages[0].text, cold.text);
  assert.deepEqual((await web({messageId:codexMessageId('turn-800','input-800')})).body.messages, []);
  await files.truncate(file, Buffer.byteLength(header(projectRoot) + turns.slice(0, 200).join('')));
  assert.deepEqual((await web({messageId:target})).body.messages, []);
  assert.equal((await mcp('message_get')).isError, true);
  await files.rename(file, path.join(archive, fileName));
  file = path.join(archive, fileName);
  await resetStore();
  const archivedId = codexMessageId('turn-199','input-199');
  assert.equal((await web({messageId:archivedId})).body.archived, true);
  readRanges.length = 0;
  bodyLookups.length = 0;
  assert.equal((await mcp('message_get', {message:archivedId})).isError, undefined);
  assert.deepEqual(bodyLookups.map(([, , options]) => options.messageId), [archivedId]);
  assert.equal(readRanges.length, 1);
  assert(readRanges[0][0] > 0);
  const shared = await mcp('share_link', {message:archivedId});
  assert(!shared.isError, JSON.stringify(shared));
  const link = payload(shared).href;
  const viaLink = project => client.callTool(toolCall('message_get', {project, link}));
  const archivedWeb = await web({messageId:new URL(link,'http://localhost').searchParams.get('message')});
  const archivedMessage = payload(await viaLink('test')).message;
  assert.deepEqual(archivedWeb.body.messages.map(m=>[m.id,m.text]), [[archivedMessage.id,archivedMessage.text]]);
  assert.deepEqual(archivedMessage, payload(await mcp('message_get', {message:archivedId})).message);
  assert.equal((await viaLink('other')).isError, undefined);
  assert.equal((await mcp('message_get', {link})).isError, true);
  assert.equal((await mcp('message_get', {project:'other', message:archivedId})).isError, undefined);
  assert.equal((await files.stat(file)).isFile(), true);
  await files.writeFile(file, header(path.dirname(projectRoot)) + turns[199]);
  assert.equal((await web({messageId:archivedId})).status, 403);
  assert.equal((await mcp('message_get', {message:archivedId})).isError, true);
  await files.unlink(file);
  assert.equal((await web({messageId:archivedId})).status, 404);
});

test('bound employee and task links use current persisted content through HTTP and registered MCP', async t => {
  const projectRoot = await files.mkdtemp(path.join(os.tmpdir(),'bound-links-'));
  const sessionRoot = path.join(projectRoot,'sessions');
  await files.mkdir(sessionRoot);
  const agentId = 'developer';
  const agentConversationStore = await createAgentConversationStore({stateFile:path.join(projectRoot,'bindings.json'),
    historyRoot:path.join(projectRoot,'history'), groupRoom:{getAgent:id=>id===agentId?{id}:null}, roomDirectory:{list:()=>[],get:()=>null}});
  const rows = [];
  for (const kind of ['direct','task']) {
    const threadId=randomUUID(), conversationId='conversation-'+kind;
    await agentConversationStore.bindRuntime({agentId,conversationId,runtimeSessionId:threadId,conversationKind:kind,projectId:'test'});
    rows.push({threadId,conversationId,agentId,role:kind});
  }
  const directory={list:async()=>({projects:[{projectId:'test',employeeId:agentId,name:'研发',mainThreadId:rows[0].threadId,
    mainConversationId:rows[0].conversationId,conversations:rows}]})};
  const conversations=createJsonlConversationStore({projectRoot,sessionRoot,onChange(){}});
  const employeeRuntime={supportsEmployee:id=>id===agentId, ownsConversation:b=>b.conversationId===rows[0].conversationId,
    ownsThread:id=>id===rows[0].threadId,readSession:(id,page)=>{assert.equal(id,agentId);return conversations.findSession(rows[0].threadId,'all',page)}};
  const agentTasks={ownsThread:id=>id===rows[1].threadId};
  const followUpQueue={list:()=>[]};
  const conversationRoutes=createConversationRoutes({projectRoot,conversations,agentConversationStore,employeeRuntime,agentTasks,execution:{},followUpQueue});
  const usage=featureUsage(projectRoot);
  const server=createServer(async(req,res)=>{
    try {await conversationRoutes(req,res,new URL(req.url,'http://localhost'));}
    catch(error){sendJson(res,{error:error.message},error.statusCode||500)}
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const external=externalRoutes({events:projectEvents(projectRoot,usage),usage,projectRoot,directory,conversations,followUpQueue,conversationRoutes});
  const runtime=await listenRuntimeMcp(external.runtimeServer);
  const config=runtime.config('test-thread',()=>({actor:'Negus 助手',projects:['test']}))['mcp_servers.negus'];
  const client=new Client({name:'bound-links',version:'1'});
  t.after(async()=>{await client.close();await runtime.close();server.close();conversations.close();await agentConversationStore.close();usage.close();await files.rm(projectRoot,{recursive:true,force:true})});
  await client.connect(new StreamableHTTPClientTransport(new URL(config.url),{requestInit:{headers:config.http_headers}}));
  const call=(action,args)=>client.callTool(toolCall(action,{project:'test',...args}));
  const payload=r=>{assert(!r.isError,JSON.stringify(r));return r.structuredContent??JSON.parse(r.content[0].text)};
  for(const {threadId,conversationId,role} of rows){
    const file=path.join(sessionRoot,`rollout-${threadId}.jsonl`);
    const write=text=>files.writeFile(file,lines({timestamp,type:'session_meta',payload:{id:threadId,cwd:projectRoot}})+(text?turn(1,{text}):'')+turn(2));
    const message=codexMessageId('turn-1','input-1');
    await write(role+' original');
    const link=payload(await call('share_link',{thread:threadId,message})).href;
    const params=new URL(link,'http://localhost').searchParams;
    assert.equal(params.get('conversation'),conversationId);
    const query=new URLSearchParams({threadId:params.get('thread'),conversationId:params.get('conversation'),messageId:params.get('message')});
    for(const text of [role+' original',role+' edited current',null]){
      if(text!==role+' original') await write(text);
      const response=await fetch(`http://127.0.0.1:${server.address().port}/api/session?${query}`);
      const body=await response.json(); assert.equal(response.status,200,JSON.stringify(body.error));
      const result=await call('message_get',{link});
      if(!text){assert.deepEqual(body.messages,[]);assert.equal(result.isError,true);assert.match(JSON.stringify(result),/消息不存在或已删除/);continue}
      assert.deepEqual(body.messages.map(m=>[m.id,m.text]),[[message,text]]);
      const actual=payload(result).message;
      assert.deepEqual([actual.id,actual.text],[message,text]);
      assert.deepEqual(actual,payload(await call('message_get',{thread:threadId,message})).message);
    }
  }
});

test('isolated copy of a real uncompressed history matches the formal full parser', {
  skip: !process.env.NEGUS_LOOKUP_SAMPLE,
}, async t => {
  const original = process.env.NEGUS_LOOKUP_SAMPLE;
  assert(original.endsWith('.jsonl'));
  const source = await files.readFile(original);
  const meta = JSON.parse(source.subarray(0, source.indexOf(10)).toString());
  assert.equal(meta.type, 'session_meta');
  assert(!meta.payload.source?.subagent);
  const threadId = meta.payload.id;
  const root = await files.mkdtemp(path.join(os.tmpdir(), 'negus-real-history-'));
  const sessionRoot = path.join(root, 'sessions');
  const file = path.join(sessionRoot, path.basename(original));
  await files.mkdir(sessionRoot);
  await files.writeFile(file, source);
  let store;
  t.after(async () => {
    store?.close();
    await files.rm(root, { recursive: true, force: true });
  });
  const setup = () => createJsonlConversationStore({ sessionRoot, projectRoot:root, projectRoots:[meta.payload.cwd],
    registerMedia: source => ({id:source}), onChange() {} });
  store = setup();
  const formal = await store.findSession(threadId, 'all');
  assert(formal.messages.length > 10);
  const expected = formal.messages[Math.floor(formal.messages.length / 4)];
  assert(expected.id);
  const indexRoot = path.join(root, 'runtime', 'conversation-index');
  const [index] = (await files.readdir(indexRoot)).filter(name => name.startsWith('messages-'));
  assert(index, 'real fixture must be eligible for the indexed path');
  await files.unlink(path.join(indexRoot,index));

  const ranges = [];
  const rawOpen = files.open;
  t.mock.method(files, 'open', async (...args) => {
    const handle = await rawOpen(...args);
    if (args[0] === file) {
      const read = handle.read.bind(handle);
      handle.read = async (buffer, offset, length, position) => {
        const result = await read(buffer, offset, length, position);
        if (result.bytesRead) ranges.push([position, result.bytesRead]);
        return result;
      };
    }
    return handle;
  });
  const parse = JSON.parse;
  let events = 0;
  t.mock.method(JSON, 'parse', (...args) => {
    const result = parse(...args);
    if (result?.timestamp && result?.type && result?.payload) events++;
    return result;
  });
  const reset = async () => {
    store.close();
    store = setup();
    await store.getSessionResumeInfo(threadId);
    ranges.length = 0;
    events = 0;
  };
  const lookup = async () => {
    const start = performance.now();
    const result = await store.findSession(threadId, 'all', {messageId:expected.id});
    assert.equal(result.messageLookup, true);
    assert.deepEqual(result.messages, [expected]);
    return { ranges:[...ranges], events, ms:Number((performance.now()-start).toFixed(2)) };
  };
  await reset();
  const cold = await lookup();
  assert.deepEqual(cold.ranges, [[0, source.length]]);
  await reset();
  const indexed = await lookup();
  assert.equal(indexed.ranges.length, 1);
  assert(indexed.ranges[0][0] > 0 && indexed.ranges[0][1] < source.length);
  assert(indexed.events < cold.events);
  t.diagnostic(JSON.stringify({cold, indexed, messages:formal.messageCount}));
});
