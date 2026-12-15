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
  test((background ? 'background cwd fallback' : 'ordinary identity') + ' selects only the personal project at a shared root', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'mcp-project-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const personal = 'project:personal:fixture';
    const employee = 'project:employee:fixture';
    const projects = [
      { projectId: employee, kind: 'employee', root },
      { projectId: personal, kind: 'personal', root },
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
    const server = externalTools({ projectRoot: root, conversations: {}, access: { authorize },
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
    assert.deepEqual(JSON.parse(list.content[0].text).projects.map(p => p.projectId), [personal]);
    const version = project => client.callTool(toolCall('version_get', { project }));
    assert.match((await version(personal)).content[0].text, /fixture/);
    assert.equal((await version(employee)).isError, true);
  });
}
