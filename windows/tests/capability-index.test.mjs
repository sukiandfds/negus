import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createToolGroups } from '../server/external-assistant/mcp-tool-groups.mjs';
import { externalTools } from '../server/external-assistant/tools.mjs';
import { generateCapabilityIndex, installCapabilityIndex } from '../server/conversations/capability-index.mjs';
import { conversationPrompt } from '../server/conversations/conversation-prompt.mjs';
import { sourceTaskRows, tasksWithDelivery } from '../server/tasks/task-routes.mjs';

const register = options => externalTools({ projectRoot: process.cwd(), conversations: {}, ...options });
const splitIndex = index => {
  const newline = index.indexOf('\n');
  return { version: index.slice(0, newline), body: index.slice(newline + 1) };
};

test('employee prefix uses only registered operations and is stable across requests', () => {
  const index = generateCapabilityIndex(register);
  assert.equal(index, generateCapabilityIndex(register));
  assert.doesNotMatch(index, /functions\.exec|tools\.mcp__|ALL_TOOLS/);
  assert.match(index, /^消息→员工→后台任务 source_task$/m);
  assert.match(index, /^项目→任务 project_task$/m);
  assert.match(index, /^消息→对话详情 conv_context$/m);
  assert.match(index, /^消息→对话详情 conv_session$/m);
  assert.match(index, /^消息→审批 approval$/m);
  assert.match(index, /^消息→群聊 room_list$/m);
  assert.match(index, /^项目 project_list$/m);
  assert.match(index, /^对话→公开链接 public_source_read$/m);
  assert.doesNotMatch(index, /\b\w+\(|必填|选填|\bconversation_model_get\b/);
  const tips = [];
  void register({ describeGroup(_group, _signatures, actions) {
    tips.push(...actions.flatMap(action => action.tip ? [action.tip] : []));
  } }).close();
  assert.equal(tips.length, 6);
  assert.deepEqual(splitIndex(index).body.split('\n').slice(3, 9), tips.sort());
  const expanded = splitIndex(generateCapabilityIndex(options => register({ ...options, conversations: { getModelSelection() {} } })));
  assert.equal(expanded.body, splitIndex(index).body);
  assert.notEqual(expanded.version, splitIndex(index).version);
  installCapabilityIndex(register);
  const first = conversationPrompt('员工甲', '当前任务 A');
  const next = conversationPrompt('员工乙', '当前任务 B');
  assert.ok(first.includes(index));
  assert.equal(first.indexOf(index), first.lastIndexOf(index));
  assert.equal(first.split('员工甲')[0], next.split('员工乙')[0]);
  assert.ok(!conversationPrompt().includes(index));
});

test('registered groups and required fields determine the version without expanding navigation', () => {
  function indexFor(project) {
    return splitIndex(generateCapabilityIndex(({ describeGroup }) => {
      const { register, flush } = createToolGroups(() => {});
      register('task_get', '读取任务', z.object({ task: z.string(), project }), false, () => {});
      flush(describeGroup);
      return { close() {} };
    }));
  }
  const optional = indexFor(z.string().optional());
  const required = indexFor(z.string());
  assert.match(optional.body, /^项目→任务 project_task$/m);
  assert.doesNotMatch(optional.body, /source_task|task_get/);
  assert.deepEqual(optional, indexFor(z.string().optional()));
  assert.equal(optional.body, required.body);
  assert.notEqual(optional.version, required.version);
});

test('explicit task IDs span employees while the default list stays local', () => {
  const rows = ['a','b','c'].map(id => ({ id, runtime: { threadId: 'thread-' + id },
    conversationId: 'chat-' + id, agentId: id === 'b' ? 'other' : 'dev' }));
  const kernel = { tasks: () => rows, list: () => rows, get: id => rows.find(r => r.id === id),
    deliveries: () => [{ taskId: 'a', state: 'failed' }] };
  const source = { agentId: 'dev', runtime: { threadId: 'main' } };
  const [a,b,c] = tasksWithDelivery(kernel);
  assert.deepEqual(sourceTaskRows(kernel, { taskIds: ['c','b','c','unknown','a'] }, source), [c,b,a]);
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
