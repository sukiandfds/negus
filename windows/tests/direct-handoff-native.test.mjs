import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createAppServerClient, resolveCodexCommand } from '../server/execution/app-server-client.mjs';
import { startDirectHandoff, startDirectTurn } from '../server/conversations/conversation-provider-handoff.mjs';
import { topicWriter } from '../server/status-panel/topics.mjs';

test('native handoff first HTTP request includes the current input and filtered details once', { timeout: 30000 }, async t => {
  try { resolveCodexCommand(); } catch (error) { t.skip(error.message); return; }
  const root = await mkdtemp(path.join(os.tmpdir(), 'negus-native-handoff-'));
  const requests = [];
  const waiters = [];
  const responses = createServer(async (req, res) => {
    if (!req.url.endsWith('/responses')) { res.writeHead(404).end(); return; }
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    waiters.shift()?.();
    const number = requests.length;
    const message = { type:'message',id:'msg_fixture_'+number,role:'assistant',content:[] };
    res.writeHead(200, { 'Content-Type':'text/event-stream' });
    for (const event of [
      { type:'response.created',response:{id:'fixture_'+number} },
      { type:'response.output_item.added',output_index:0,item:message },
      { type:'response.output_item.done',output_index:0,item:{...message,content:[{type:'output_text',text:'synthetic result'}]} },
      { type:'response.completed',response:{id:'fixture_'+number,usage:{input_tokens:8,output_tokens:4,total_tokens:12}} },
    ]) res.write('data: '+JSON.stringify(event)+'\n\n');
    res.end();
  });
  await new Promise(resolve => responses.listen(0, '127.0.0.1', resolve));
  const client = createAppServerClient({codexHome:root,workingDirectory:root,sanitizeEnvironment:true,
    environment:{NEGUS_INSTALL_ROOT:root}});
  t.after(async()=>{
    client.close();responses.closeAllConnections();
    await new Promise(resolve=>responses.close(resolve));
    await rm(root,{recursive:true,force:true,maxRetries:5});
  });
  await writeFile(path.join(root,'config.toml'), `model_provider = "fixture"
model = "gpt-5.4"
[model_providers.fixture]
name="fixture"
base_url="http://127.0.0.1:${responses.address().port}/v1"
wire_api="responses"`);
  const topics = topicWriter(root);
  const send=async (threadId,text,options={})=>{
    const observed=new Promise(resolve=>waiters.push(resolve));
    let unsubscribe;
    const completed=new Promise(resolve=>{unsubscribe=client.subscribe(({method,params})=>{
      if(method==='turn/completed'&&params?.threadId===threadId)resolve(params.turn);
    });});
    try {
      await startDirectTurn(client,{threadId,input:[{type:'text',text}],clientUserMessageId:text,developerInstructions:'fixture role'},options);
      await observed;
      assert.equal((await completed).status,'completed');
      return requests.at(-1);
    }finally{unsubscribe();}
  };
  const {thread:source}=await client.request('thread/start',{cwd:root,persistExtendedHistory:true});
  await send(source.id,'SYNTHETIC_OLD_NATIVE_TRANSCRIPT');
  const topicPath=path.join(root,'runtime','conversation-topics',createHash('sha256').update(source.id).digest('hex'),'topics.json');
  await mkdir(path.dirname(topicPath),{recursive:true});
  await writeFile(topicPath,JSON.stringify([{
    id:'fixture-topic',title:'SYNTHETIC_FILTERED_TOPIC',summary:'SYNTHETIC_VERIFIED_RESULT',stage:'已验证',
    at:new Date().toISOString(),requirement:'FEAT-001#example',actions:[
      {kind:'command',text:'SYNTHETIC_COMMAND_LOG'},{kind:'commit',text:'验收通过',ref:'def1234'},
    ],
  }]));
  let targetId;
  await startDirectHandoff({previous:{threadId:source.id},start:()=>client.request('thread/start',{cwd:root,persistExtendedHistory:true}),
    discard:id=>client.request('thread/unsubscribe',{threadId:id}),
    register:async id=>{targetId=id;await client.request('thread/name/set',{threadId:id,name:'isolated handoff'});}});
  const after=await send(targetId,'SYNTHETIC_NEW_INPUT',{topics,publicThreadId:source.id,firstHandoff:true});
  const input=JSON.stringify(after.input);
  assert.match(input,/SYNTHETIC_NEW_INPUT/);
  assert.equal(input.match(/SYNTHETIC_FILTERED_TOPIC/g)?.length,1);
  assert.match(input,/SYNTHETIC_VERIFIED_RESULT.*FEAT-001#example.*def1234/u);
  assert.doesNotMatch(input,/SYNTHETIC_OLD_NATIVE_TRANSCRIPT|SYNTHETIC_COMMAND_LOG/u);
  const next=await send(targetId,'SYNTHETIC_NEXT_INPUT',{topics,publicThreadId:source.id});
  const dev=next.input.filter(item=>item.role==='developer').map(item=>JSON.stringify(item));
  // The prior native turn can still be in the provider's transcript. It cannot
  // be appended a second time as a new handoff.
  assert.ok(dev.join('\n').match(/SYNTHETIC_FILTERED_TOPIC/g)?.length <= 1 || !dev.join('\n').includes('SYNTHETIC_FILTERED_TOPIC'));
});
