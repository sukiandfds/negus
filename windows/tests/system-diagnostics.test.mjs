import { toolCall } from './fixtures/mcp-call.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { z } from "zod";
import { projectEvents } from "../server/external-assistant/project-events.mjs";
import { registerSystemTools } from "../server/external-assistant/system-tools.mjs";
import { externalTools } from "../server/external-assistant/tools.mjs";
import { dispatchMcpHttp } from "../server/external-assistant/mcp-http.mjs";

test("diagnostics_list reads back a project mismatch through MCP", async t => {
  const projectRoot = await mkdtemp(tmpdir()+"/diagnostics-");
  t.after(()=>rm(projectRoot,{recursive:true,force:true}));
  const events = projectEvents(projectRoot);
  const directory = {list:async()=>({projects:["A","B"].map(projectId=>({projectId,conversations:[]}))})};
  async function call(actor,name,project) {
    const access = {authorize:async()=>({actor,projects:["A"],revision:1})};
    const reply = await dispatchMcpHttp(externalTools({events,projectRoot,directory,access,conversations:{}}),
      {accept:"application/json, text/event-stream","content-type":"application/json"},
      {jsonrpc:"2.0",id:1,method:"tools/call",params:toolCall(name, {project})});
    const {result} = JSON.parse(reply.body);
    assert.equal(Boolean(result.isError),project==="B");
    return JSON.parse(result.content[0].text);
  }
  const rejected = await call("me","conversation_list","B");
  assert.deepEqual((await call("peer","diagnostics_list","A")).entries,[]);
  const {entries} = await call("me","diagnostics_list","A");
  assert.equal(entries.length,1);
  assert.equal(entries[0].callId,rejected.callId);
  assert.equal(entries[0].state,"denied");
  assert.equal(entries[0].tool,"conversation_list");
  assert.ok(entries[0].at);
});

test("diagnostics_list isolates access denials and resumes both streams", async t => {
  const root = await mkdtemp(tmpdir()+"/diagnostics-");
  t.after(()=>rm(root,{recursive:true,force:true}));
  const events = projectEvents(root);
  t.mock.timers.enable({apis:["Date"],now:1000});
  let run;
  registerSystemTools({deps:{events},id:z.string(),register(name,desc,schema,handler){
    if(name==="diagnostics_list") run=handler;
  }});
  const projectId="project:personal:negus";
  const read=(after,ctx)=>run({after},{projectId:projectId},[],ctx);
  const add=(project,state,actor="me")=>events.append(project,{state,actor,tool:"read",objectId:"private"});
  const failure=await add(projectId,"failed","peer");
  for(let i=0;i<98;i++) await add(projectId,"completed");
  await add("B","failed");
  await add("@access","denied","peer");
  await add("@access","completed");
  await add("@access","failed");
  const {objectId,...mine}=await add("@access","denied");
  const {objectId:ignored,...again}=await add("@access","denied");
  const me={actor:"me"};
  const first=await read(undefined,me);
  assert.deepEqual(first.entries,[failure,mine]);
  t.mock.timers.tick(1);
  const stop=await add(projectId,"interrupted");
  const local=await add(projectId,"denied");
  const second=await read(first.next,me);
  assert.deepEqual(second.entries,[again,stop,local]);
  assert.deepEqual(await read(second.next,me),{entries:[],next:second.next});
  await assert.rejects(read(first.next,{actor:"peer"}),/游标/);
  for(const ctx of [undefined,{}, {actor:""}]) {
    assert.deepEqual((await read(undefined,ctx)).entries,[failure,stop]);
  }
});

test("diagnostics_list resumes colon-containing event IDs in both streams", async () => {
  const projectId="project:personal:negus";
  const row=(project,state)=>({id:project+":event:1",project,state,actor:"me",at:"1"});
  const failure=row(projectId,"failed");
  const denial=row("@access","denied");
  const events={
    async list(project,after){
      assert.equal(project,projectId);
      if(after) assert.equal(after,failure.id);
      return {events:after ? [] : [failure]};
    },
    async history(project){
      assert.equal(project,"@access");
      return [denial];
    }
  };
  let run;
  registerSystemTools({deps:{events},id:z.string(),register(name,desc,schema,handler){
    if(name==="diagnostics_list") run=handler;
  }});
  const read=after=>run({after},{projectId},[],{actor:"me"});
  const first=await read();
  assert.deepEqual(first.entries.map(e=>e.id),[failure.id,denial.id]);
  assert.deepEqual(await read(first.next),{entries:[],next:first.next});
});
