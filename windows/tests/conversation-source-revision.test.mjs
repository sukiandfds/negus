import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppServerConversationStore } from '../server/conversations/app-server-conversation-store.mjs';
import { createJsonlConversationStore } from '../server/conversations/jsonl-conversation-store.mjs';
import { createConversationService } from '../server/conversations/conversation-service.mjs';

test('native list asks for all subagent sources and labels only native source, not fork parent', async () => {
  const root = process.cwd();
  const seen = [];
  const store = createAppServerConversationStore({ projectRoot: root, autoTitleEnabled: false,
    client: { subscribe: () => () => {}, close() {}, request: async (method, params) => {
      assert.equal(method, 'thread/list'); seen.push(params.sourceKinds);
      return { data: [
        { id: 'native', cwd: root, updatedAt: 1, source: { subAgent: { thread_spawn: { parent_thread_id: 'parent', depth: 1 } } } },
        { id: 'native-lower', cwd: root, updatedAt: 1, source: { subagent: { thread_spawn: { parent_thread_id: 'parent-lower', depth: 1 } } } },
        { id: 'fork', cwd: root, updatedAt: 1, source: 'appServer', parentThreadId: 'parent' },
      ] };
    } },
  });
  try {
    const sessions = await store.listSessions();
    assert.equal(sessions.find(item => item.threadId === 'native').nativeSubagent, true);
    assert.equal(sessions.find(item => item.threadId === 'native').parentThreadId, 'parent');
    assert.equal(sessions.find(item => item.threadId === 'native-lower').nativeSubagent, true);
    assert.equal(sessions.find(item => item.threadId === 'native-lower').parentThreadId, 'parent-lower');
    assert.equal(sessions.find(item => item.threadId === 'fork').nativeSubagent, false);
    assert.ok(['subAgent', 'subAgentReview', 'subAgentCompact', 'subAgentThreadSpawn', 'subAgentOther', 'appServer'].every(kind => seen[0].includes(kind)));
  } finally { store.close(); }
});

test('supplemental messages prevent reuse of an incomplete history-file revision', async () => {
  let extra = [];
  const service = createConversationService({ primary: { getSourceRevision: async () => 'r1' }, fallback: {},
    supplementalMessages: { list: async () => extra } });
  assert.equal(await service.getSourceRevision('t1'), 'r1');
  extra = [{ id: 'image-result' }];
  assert.equal(await service.getSourceRevision('t1'), null);
});

test('unchanged list reuses preview; Desktop writes invalidate revision without changing message time', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-source-revision-'));
  const id = '00000000-0000-4000-8000-000000000001';
  const file = path.join(root, `rollout-${id}.jsonl`);
  const timestamp = '2026-11-01T00:00:00Z';
  await fs.writeFile(file, [
    { type: 'session_meta', payload: { id, cwd: root } },
    { timestamp, type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] } },
  ].map(JSON.stringify).join('\n') + '\n');
  const thread = { id, cwd: root, path: file, updatedAt: Date.parse(timestamp) / 1000 };
  const calls = [];
  const store = createAppServerConversationStore({ projectRoot: root, autoTitleEnabled: false,
    client: { subscribe: () => () => {}, close() {}, request: async method => {
      calls.push(method); assert.equal(method, 'thread/list'); return { data: [thread] };
    } },
  });
  const history = createJsonlConversationStore({ sessionRoot: root, projectRoot: root, registerMedia: () => null });
  const originalOpen = fs.open;
  let reads = 0;
  fs.open = async (...args) => { if (args[0] === file) reads++; return originalOpen(...args); };
  try {
    const [first] = await store.listSessions();
    const initialReads = reads;
    assert.ok(first.sourceRevision);
    const [unchanged] = await store.listSessions();
    assert.equal(unchanged.sourceRevision, first.sourceRevision);
    assert.equal(reads, initialReads, 'unchanged history must not be opened again');
    await fs.appendFile(file, JSON.stringify({ type: 'turn_context', payload: { model: 'new-model', effort: 'high' } }) + '\n');
    const [changed] = await store.listSessions();
    assert.notEqual(changed.sourceRevision, first.sourceRevision);
    assert.equal(changed.updatedAt, first.updatedAt, 'a non-message write still changes the revision');
    assert.ok(reads > initialReads);
    assert.equal((await history.findSession(id)).sourceRevision, changed.sourceRevision);
    assert.ok(calls.every(method => method === 'thread/list'), 'listing must never resume or read native turns');
  } finally {
    fs.open = originalOpen;
    store.close(); history.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});


test('imageGenerationRuns supplies one revision for the list, five-message body and conditional read', async t => {
  const {createImageGenerationRunStore}=await import('../server/image-generation/image-generation-run-store.mjs');
  const {createConversationRoutes}=await import('../server/conversations/routes/conversation-routes.mjs');
  const {createServer}=await import('node:http');
  const runs=createImageGenerationRunStore({media:{reference:()=>assert.fail('no media needed')}});
  const threadId='t1';
  const history={threadId,sourceRevision:'r1',updatedAt:'2026-01-01T00:00:00Z',messages:Array.from({length:8},(_,i)=>({
    id:'m'+i,role:'assistant',text:'row'+i,createdAt:new Date(i*1000).toISOString()}))};
  let bodyReads=0, imageReads=0;
  const service=createConversationService({primary:{getSourceRevision:async()=>'r1',listSessions:async()=>[history],
    findSession:async()=>{bodyReads++;return history},getGoal:async()=>({goal:null}),getPendingUserInput:async()=>null},
    fallback:{listSessions:async()=>[]},supplementalMessages:{...runs,list:id=>{imageReads++;return runs.list(id)}}});
  assert.equal(await service.getSourceRevision(threadId),'r1');
  await runs.create({threadId,runId:'one',text:'example',intent:{resolution:'1K',size:'1:1',n:1}});
  const revision=await service.getSourceRevision(threadId);
  assert.match(revision,/^r1\|images:/);
  assert.equal((await service.listSessions('all',false))[0].sourceRevision, revision);
  const route=createConversationRoutes({projectRoot:process.cwd(),conversations:service,execution:{getStatus:()=>({active:false})},
    followUpQueue:{list:()=>[]},contextManagement:{load:async()=>({})}});
  const server=createServer((req,res)=>route(req,res,new URL(req.url,'http://localhost')).catch(e=>res.writeHead(500).end(JSON.stringify({error:e.message}))));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const read=async version=>{
    const result=await fetch(`http://127.0.0.1:${server.address().port}/api/session?threadId=t1&view=1&limit=5&sourceRevision=${encodeURIComponent(version)}`).then(r=>r.json());
    assert.equal(result.error,undefined);
    return result;
  };
  const first=await read('r1');
  assert.equal(first.session.messages.length,5);
  assert.equal(first.sourceRevision,revision);
  assert.equal((await read(revision)).session,null);
  assert.deepEqual([bodyReads,imageReads],[1,1]);
  await runs.fail('one','changed');
  const next=await read(revision);
  assert.notEqual(next.sourceRevision,revision);
  assert.equal(next.sourceRevision,(await service.listSessions('all',false))[0].sourceRevision);
  assert.match(next.session.messages.at(-1).text,/changed/);
  assert.deepEqual([bodyReads,imageReads],[2,2]);
});
