import { actionSchema, toolCall } from './fixtures/mcp-call.mjs';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppServerClient, resolveCodexCommand } from '../server/execution/app-server-client.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { allowProjectMcp, backgroundToolConfig, executionParams, withProjectAccess } from '../server/execution/execution-policy.mjs';
import { taskConversationOptions } from '../server/tasks/task-thread.mjs';
import { unloadIdleThread } from '../server/conversations/native-resume.mjs';

test('native Codex resumes a persisted background thread with the shared MCP grant', { timeout: 20000 }, async t => {
  try { resolveCodexCommand(); } catch (error) { t.skip(error.message); return; }
  const root = await mkdtemp(path.join(os.tmpdir(),'negus-native-check-'));
  const audits = [], reports = [];
  const native = createAppServerClient({codexHome:root,workingDirectory:root,requestTimeoutMs:12000,sanitizeEnvironment:true});
  const routes = externalRoutes({projectRoot:root,conversations:{},directory:{list:async()=>({projects:[{projectId:'probe',name:'Probe'}]})},events:{append:async(_,e)=>audits.push(e)}});
  const listener = await listenRuntimeMcp(routes.runtimeServer);
  const requestArrived = Promise.withResolvers();
  const completeResponse = Promise.withResolvers();
  const model = createServer(async (req,res)=>{
    for await(const _ of req) {}
    requestArrived.resolve();
    await completeResponse.promise;
    const message={type:'message',id:'msg_probe',role:'assistant',content:[]};
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    for (const evt of [
      {type:'response.created',response:{id:'probe'}},
      {type:'response.output_item.added',output_index:0,item:message},
      {type:'response.output_item.done',output_index:0,item:{...message,content:[{type:'output_text',text:'probe persisted'}]}},
      {type:'response.completed',response:{id:'probe',usage:{input_tokens:8,output_tokens:4,total_tokens:12}}},
    ]) res.write('data: '+JSON.stringify(evt)+'\n\n');
    res.end();
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  try {
    await writeFile(path.join(root,'config.toml'), `model_provider = "fixture"
model = "gpt-5.4"
[model_providers.fixture]
name="fixture"
base_url="http://127.0.0.1:${model.address().port}/v1"
wire_api="responses"
[mcp_servers.negus_image]
command="/negus-retired-image-mcp"
required=true`);
    const config = listener.config('task',()=>({actor:'验收后台助手',level:'read',projects:['probe']}),{reportProgress:async entry=>{reports.push(entry);return {reported:true}}});
    const { thread: empty } = await withProjectAccess(root, () => native.request('thread/start', {
      cwd: root, persistExtendedHistory: true, config: backgroundToolConfig,
    }));
    await native.request('thread/name/set', { threadId: empty.id, name: '新派工尚未发送首轮' });
    assert.equal((await native.request('thread/read', { threadId: empty.id, includeTurns: false })).thread.status.type, 'idle');
    await unloadIdleThread(native, empty.id);
    const emptyConfig = allowProjectMcp(listener.config('empty', () => ({
      actor: '验收后台助手', level: 'read', projects: ['probe'],
    })));
    const first = await withProjectAccess(root, () => native.request('thread/resume', {
      threadId: empty.id, config: { ...backgroundToolConfig, ...emptyConfig }, persistExtendedHistory: true,
    }));
    assert.equal(first.thread.id, empty.id);
    const firstCatalogue = await native.request('mcpServerStatus/list', { threadId: empty.id, serverName: 'negus' });
    assert.ok(firstCatalogue.data[0].tools.project_list);
    const {thread} = await native.request('thread/start',{cwd:root, persistExtendedHistory:true,config:backgroundToolConfig});
    const done = new Promise(resolve=>native.subscribe(({method,params})=>{
      if(method==='turn/completed' && params.threadId===thread.id) resolve(params.turn);
    }));
    await native.request('turn/start',{threadId:thread.id,input:[{type:'text',text:'probe'}]});
    await requestArrived.promise;
    assert.equal((await native.request('thread/read', { threadId: thread.id, includeTurns: false })).thread.status.type, 'active');
    assert.equal(await unloadIdleThread(native, thread.id), false);
    completeResponse.resolve();
    assert.equal((await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error('turn timeout')),10000).unref())])).status,'completed');
    const state=await native.request('thread/read',{threadId:thread.id,includeTurns:false});
    assert.equal(state.thread.status.type,'idle');
    const options = taskConversationOptions({
        thread, task: { background: true }, instructions: () => '', backgroundConversationMcp: () => config,
    });
    assert.equal(options.reloadToolsWhenIdle, true);
    await unloadIdleThread(native, thread.id);
    const resumeParams = {threadId:thread.id, ...options.resume, persistExtendedHistory:true};
    await withProjectAccess(root, async () => {
      assert.equal(executionParams('thread/resume', resumeParams).config['mcp_servers.negus'].enabled, false);
    });
    allowProjectMcp(config);
    const resumed = await withProjectAccess(root, () => native.request('thread/resume', {
      ...resumeParams, config: { 'mcp_servers.negus': config['mcp_servers.negus'] },
    }));
    assert.equal(resumed.thread.id, thread.id);
    assert.equal(resumed.thread.turns.at(-1).status, 'completed');
    assert.match(JSON.stringify(resumed.thread.turns.at(-1).items), /probe persisted/);
    const result = await native.request('mcpServerStatus/list',{threadId:thread.id,serverName:'negus'});
    assert.ok(actionSchema(Object.values(result.data[0].tools), 'report_background_progress'));
    const call=(action,args={})=>{
      const { name: tool, arguments: input } = toolCall(action, args);
      return native.request('mcpServer/tool/call', {threadId:thread.id,server:'negus',tool,arguments:input});
    };
    assert.equal(JSON.parse((await call('project_list')).content[0].text).projects[0].projectId,'probe');
    assert.equal((await call('cloudflare_status')).isError, true);
    const report=await call('report_background_progress',{requestId:'native-probe',text:'真实 app-server'});
    assert.equal(JSON.parse(report.content[0].text).reported,true);
    assert.equal(reports.length,1);
    assert.ok(audits.some(e=>e.actor==='验收后台助手'&&e.tool==='report_background_progress'));
    listener.release('task');
    const revoked=await call('project_list').catch(()=>({isError:true}));
    assert.equal(revoked.isError,true);
  } finally {
    completeResponse.resolve();
    native.close();
    model.closeAllConnections();
    await new Promise(resolve => model.close(resolve));
    await listener.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
