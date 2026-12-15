import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { withCopyHistory } from '../server/conversations/conversation-copy.mjs';
import { createJsonlConversationStore } from '../server/conversations/jsonl-conversation-store.mjs';
import { createProviderConversationStore } from '../server/conversations/provider-conversation-store.mjs';

test('paginated copy reopens with one reply and no runtime; first selected model resumes the same copy', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'negus-unbound-'));
  const dir = path.join(root,'sessions'); await fs.mkdir(dir);
  const file = path.join(dir,'original.jsonl'), timestamp = new Date().toISOString();
  await fs.writeFile(file, [
    {type:'session_meta',payload:{id:'original',cwd:root,history_mode:'paginated'}},
    {type:'event_msg',payload:{type:'item_completed',turn_id:'t',item:{type:'UserMessage',id:'u',content:[{type:'text',text:'old question'}]}}},
    {type:'event_msg',payload:{type:'item_completed',turn_id:'t',item:{type:'AgentMessage',id:'a',text:'old answer',phase:'final_answer'}}},
    {type:'event_msg',payload:{type:'agent_message',message:'old answer'}},
  ].map(row=>JSON.stringify({...row,timestamp})).join('\n')+'\n');
  const history=createJsonlConversationStore({sessionRoot:dir,projectRoot:root,onChange(){}});
  t.after(async()=>{history.close(); await fs.rm(root,{recursive:true,force:true});});
  const calls=[], runtime={resumeProviderSession:async(id,info)=>calls.push([id,info.model]),getRuntimeContext:async()=>({model:'choice'}),sendMessage:async()=>({turn:{id:'new'}})};
  const providers={resolveRoute:({model})=>({model:model.split('::').at(-1),modelProviderId:'chosen'}),getClient:async({modelProviderId})=>modelProviderId,
    prepareResumeFile:async(_provider,info)=>{const target=path.join(dir,path.basename(info.path)); await fs.copyFile(info.path,target);return {...info,path:target}}};
  const open=()=>createProviderConversationStore({providers,current:{},createStore:()=>runtime,historyFor:()=>history,stateFile:path.join(root,'routes.json')});
  const {session}=await withCopyHistory({path:file,title:'copy'}, root,open().createReadOnlyCopy);
  const service=open(),id=session.threadId;
  assert.deepEqual((await service.findSession(id)).messages.map(m=>m.text),['old question','old answer']);
  assert.equal((await service.getRuntimeContext(id)).lastSuccessfulSettings,null);
  assert.deepEqual(calls,[]);
  await service.updateModel(id,'chosen::choice',{reasoningEffort:'medium'});
  await service.sendMessage(id,'continue',[],'submit');
  assert.deepEqual(calls,[[id,'choice']]);
  assert.deepEqual((await service.findSession(id)).messages.map(m=>m.text),['old question','old answer']);
});

test('old Negus copy retains native prefix, legacy continuation and real-time identity on reopen', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-mixed-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const file = path.join(root, 'copy.jsonl'), turn = 'old';
  const write = rows => fs.appendFile(file, rows.map(JSON.stringify).join('\n')+'\n');
  const event = (timestamp, type, rest) => ({ timestamp, type:'event_msg', payload:{type, ...rest} });
  const start = (at,id) => event(at,'task_started',{turn_id:id});
  const native = (at,type,id) => event(at,'item_completed',{turn_id:turn,item:{type,id,text:'same',content:[{type:'text',text:'same'}]}});
  const echo = id => ({timestamp:'3',type:'response_item',payload:{type:'message',role:'assistant',id,content:[{type:'output_text',text:'same'}]}});
  await write([{timestamp:'2',type:'session_meta',payload:{id:'copy',cwd:root,originator:'negus'}},start('1',turn),
    native('1','UserMessage','receipt'),event('1','user_message',{message:'same'}),native('1','AgentMessage','prefix'),
    start('3','new'),event('3','agent_message',{message:'same',phase:'final_answer'})]);
  const open = () => createJsonlConversationStore({sessionRoot:root,projectRoot:root,onChange(){}});
  let store=open();
  try {
    assert.equal((await store.findSession('copy','all')).messages.length,3);
    await write([echo('live1'),event('3','agent_message',{message:'same'}),echo('live2'),echo('not-visible')]);
    for(let i=0;i<2;i++) {
      const rows=(await store.findSession('copy','all')).messages;
      assert.deepEqual(rows.map(m=>m.itemId),[undefined,'prefix','live1','live2']);
      assert.equal(rows[2].id,'codex:new:live1');
      store.close(); store=open();
    }
  } finally { store.close(); }
});
