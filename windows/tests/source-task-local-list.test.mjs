import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { dispatchMcpHttp } from '../server/external-assistant/mcp-http.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

test('local MCP source_task.list_tasks reads project tasks, task IDs and delegates without a source conversation', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'source-task-local-list-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'runtime/local-mcp'), { recursive: true });
  await writeFile(path.join(root, 'runtime/local-mcp/grant.json'), JSON.stringify({ id: 'fixture' }));
  const employeeTask = { id: 'task-1', title: '核对', state: 'completed', result: '完成', error: '', kind: 'assistant',
    workProjectId: 'work', runtime: { threadId: 'thread-1' }, conversationId: 'chat-1', agentId: 'dev',
    createdAt: '2026-12-18T00:00:00.000Z', updatedAt: '2026-12-18T00:00:00.000Z' };
  const groupTask = { id: 'task-2', title: '群任务', state: 'running', kind: 'delegation', agentId: 'qa',
    runtime: { threadId: 'thread-2' }, conversationId: 'group-1' };
  const room = { info: () => ({ id: 'room-1', name: '项目群' }), getAgent: () => ({ name: '质检' }) };
  const routes = externalRoutes({
    projectRoot: root, conversations: {}, events: { append: async () => {} },
    tasks: { tasks: () => [employeeTask], deliveries: () => [{ id: 'delivery-1', taskId: 'task-1', state: 'delivered' }] },
    directory: { list: async () => ({ projects: [{ projectId: 'work', name: '项目', root: '/tmp', conversations: [{ threadId: 'chat-1' }] }] }) },
    roomDirectory: { list: () => [{ id: 'room-1', projectId: 'work' }], require: () => room },
    multiAgentDirectory: new Map([['room-1', { tasks: () => [groupTask], deliveries: () => [], taskRoom: room }]]),
    employeeRegistry: { list: () => [
      { id: 'dev', name: '研发', responsibility: '开发' },
      { id: 'qa', name: '质检', responsibility: '验收' },
    ] },
  });
  const call = async args => {
    const response = await dispatchMcpHttp(routes.localServer(),
      { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: toolCall('list_tasks', args) });
    const { result } = JSON.parse(response.body);
    assert.equal(Boolean(result?.isError), false, response.body.toString());
    return JSON.parse(result.content[0].text);
  };

  const project = await call({ project: 'work' });
  assert.deepEqual(project.tasks.map(row => row.id).sort(), ['task-1', 'task-2']);
  assert.equal(project.tasks.find(row => row.id === 'task-1').delivery.state, 'delivered');
  assert.equal(project.tasks.find(row => row.id === 'task-2').url, '/?view=group&roomId=room-1');
  assert.deepEqual(project.delegates.map(row => row.id), ['dev', 'qa']);

  const byIds = await call({ taskIds: ['task-2', 'task-1', 'task-2', 'missing'] });
  assert.deepEqual(byIds.tasks.map(row => row.id), ['task-2', 'task-1']);
  assert.equal(byIds.delegates, undefined);

  const delegates = await call({ delegatesOnly: true });
  assert.deepEqual(delegates.delegates.map(row => row.id), ['dev', 'qa']);

  const noSource = await call({});
  assert.deepEqual(noSource.tasks.map(row => row.id).sort(), ['task-1', 'task-2'], 'without a filter every project is read');
  assert.deepEqual(noSource.delegates.map(row => row.id), ['dev', 'qa']);
});
