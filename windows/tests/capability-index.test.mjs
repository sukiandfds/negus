import test from 'node:test';
import assert from 'node:assert/strict';
import { externalTools } from '../server/external-assistant/tools.mjs';
import { generateCapabilityIndex, installCapabilityIndex } from '../server/conversations/capability-index.mjs';
import { conversationPrompt } from '../server/conversations/conversation-prompt.mjs';
import { sourceTaskRows, tasksWithDelivery } from '../server/tasks/task-routes.mjs';

const register = options => externalTools({ projectRoot: process.cwd(), conversations: {}, ...options });

test('employee prefix uses only registered operations and is stable across requests', () => {
  const index = generateCapabilityIndex(register);
  assert.equal(index, generateCapabilityIndex(register));
  assert.match(index, /消息→员工→后台任务.*mcp__negus__source_task\(\{"action":"list_tasks","taskIds":/);
  assert.match(index, /项目→任务.*mcp__negus__project_task\(\{"action":"task_get"/);
  const when = change => generateCapabilityIndex(options => register({
    ...options, describeGroup(group, actions) {
      options.describeGroup(group, change(actions));
    },
  }));
  const removed = when(actions => actions.filter(a => a.name !== 'list_tasks'));
  assert.doesNotMatch(removed, /list_tasks|编号数组查询/);
  const renamed = when(actions => actions.map(a => a.name === 'task_get' ? { ...a, name: 'renamed_get' } : a));
  assert.match(renamed, /"action":"renamed_get"/);
  assert.doesNotMatch(renamed, /task_get/);
  assert.notEqual(index.split('\n')[0], renamed.split('\n')[0]);
  installCapabilityIndex(register);
  const first = conversationPrompt('员工甲', '当前任务 A');
  const next = conversationPrompt('员工乙', '当前任务 B');
  assert.ok(first.includes(index));
  assert.equal(first.indexOf(index), first.lastIndexOf(index));
  assert.equal(first.split('员工甲')[0], next.split('员工乙')[0]);
  assert.ok(!conversationPrompt().includes(index));
});

test('source task filter preserves visibility, original URLs, receipts and caller order', () => {
  const rows = ['a','b','c'].map(id => ({ id, runtime: { threadId: 'thread-' + id },
    conversationId: 'chat-' + id, agentId: id === 'b' ? 'other' : 'dev' }));
  const kernel = { tasks: () => rows, list: () => rows, get: id => rows.find(r => r.id === id),
    deliveries: () => [{ taskId: 'a', state: 'failed' }] };
  const source = { agentId: 'dev', runtime: { threadId: 'main' } };
  const [a,,c] = tasksWithDelivery(kernel);
  assert.deepEqual(sourceTaskRows(kernel, { taskIds: ['c','b','c','unknown','a'] }, source), [c,a]);
  assert.deepEqual(sourceTaskRows(kernel, {}, source), [a,c]);
  assert.equal(a.url, '/?thread=thread-a&agent=dev&conversation=chat-a');
  assert.equal(a.delivery.state, 'failed');
  assert.equal(rows[0].url, undefined);
  const caller = { agentId: 'manager', conversationId: 'origin', runtime: { threadId: 'public' } };
  rows[0].source = { agentId: 'manager', conversationId: 'origin', threadId: 'public' };
  assert.deepEqual(sourceTaskRows(kernel, {}, caller).map(row => row.id), ['a']);
  assert.deepEqual(sourceTaskRows(kernel, {}, { ...caller, conversationId: 'elsewhere' }), []);
  rows[0].workProjectId = 'separate';
  assert.deepEqual(sourceTaskRows(kernel, {}, caller), []);
  const room = { info: () => ({ id: 'room' }), getAgent: () => null };
  assert.equal(sourceTaskRows(kernel, { taskIds: ['c'] }, source, room)[0].url, '/?view=group&roomId=room');
});
