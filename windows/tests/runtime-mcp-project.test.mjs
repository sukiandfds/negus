import { toolCall } from './fixtures/mcp-call.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { externalTools } from '../server/external-assistant/tools.mjs';
import { extendEmployeeTasks } from '../server/tasks/employee-task-extension.mjs';

for (const background of [false, true]) {
  test((background ? 'background cwd fallback' : 'ordinary identity') + ' sees all projects and resolves exact threads', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'mcp-project-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const personal = 'project:personal:fixture';
    const employee = 'project:employee:fixture';
    const projects = [
      { projectId: employee, kind: 'employee', root },
      { projectId: personal, kind: 'personal', root, conversations: [{threadId:'thread', title:'fixture'}] },
      { projectId: 'project:personal:other', kind: 'personal', root: path.dirname(root) },
    ];
    const tasks = await extendEmployeeTasks({ runtimeOptions() {}, ownsThread: () => false, close() {} }, {
      stateRoot: root, projectRoot: root, projectIdentity: { list: () => projects },
      bindings: {}, registry: { list: () => [] }, providerForThread: async () => 'current',
      conversations: { getSessionResumeInfo: async () => ({ cwd: root }) },
      runtimeMcp: { config: (scope, authorize) => ({ scope, authorize }), release() {} },
    });
    t.after(() => tasks.close());
    const id = 'thread';
    if (background) tasks.registerTaskProvider('fixture', { tasks: () => [
      { id: 'task', background, runtime: { threadId: id }, source: { cwd: root } },
    ] });
    const { scope, authorize } = tasks.runtimeOptions({ id }).resume.config;
    assert.equal(scope, background ? 'background-conversation:thread' : 'employee-handoff:ordinary:thread');
    const server = externalTools({ projectRoot: root, conversations: {}, access: { identify: authorize },
      directory: { list: async () => ({ projects }) }, events: { async append() {} },
      readWebVersion: async () => ({ buildId: 'fixture' }),
    });
    const client = new Client({ name: 'fixture', version: '1' });
    const [left, right] = InMemoryTransport.createLinkedPair();
    await server.connect(left);
    t.after(() => server.close());
    await client.connect(right);
    t.after(() => client.close());
    const list = await client.callTool(toolCall('project_list', {}));
    assert.deepEqual(JSON.parse(list.content[0].text).projects.map(p => p.projectId), projects.map(p=>p.projectId));
    assert.ok((await client.listTools()).tools.length);
    const call = async (name,args) => JSON.parse((await client.callTool(toolCall(name,args))).content[0].text);
    assert.deepEqual((await call('conversation_list',{project:employee})).threads, []);
    assert.equal((await call('share_link',{project:employee,thread:id})).href,
      (await call('share_link',{project:personal,thread:id})).href);
    assert.ok((await call('share_link',{project:employee,thread:id})).href);
    assert.ok((await call('share_link',{project:employee,thread:'missing'})).error);
    const version = project => client.callTool(toolCall('version_get', { project }));
    assert.match((await version(personal)).content[0].text, /fixture/);
    assert.match((await version(employee)).content[0].text, /fixture/);
  });
}

test('shared MCP validates and revokes external credentials across project labels', async t => {
  const { externalAccess } = await import('../server/external-assistant/access.mjs');
  const root = await mkdtemp(path.join(os.tmpdir(), 'mcp-token-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  const access = externalAccess(root);
  const { secret } = await access.issue(0);
  const projects = [{projectId:'work', conversations:[{threadId:'target'}]}];
  const server = externalTools({projectRoot:root,conversations:{},access,secret,events:{async append() {}},
    directory:{list:async()=>({projects})},readWebVersion:async()=>({buildId:secret})});
  const client = new Client({name:'fixture',version:'1'});
  const [left,right] = InMemoryTransport.createLinkedPair();
  await server.connect(left);
  await client.connect(right);
  t.after(async()=>{await client.close(); await server.close();});
  const call = (name,args) => client.callTool(toolCall(name,args));
  assert.ok((await client.listTools()).tools.some(tool=>tool.name==='source_task'));
  const args = {project:'other',thread:'target'};
  assert.ok(JSON.parse((await call('share_link',args)).content[0].text).href);
  assert.equal((await call('conversation_rename',{...args,title:'test'})).isError,true);
  assert.equal(JSON.stringify(await call('version_get',{project:'work'})).includes(secret),false);
  await access.revoke((await access.identify(secret)).revision);
  assert.equal((await call('share_link',args)).isError,true);
});
