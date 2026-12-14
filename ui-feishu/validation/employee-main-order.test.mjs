import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { registerConversationTools } from '../../windows/server/external-assistant/conversation-tools.mjs';
import { createEmployeeProjectDirectory } from '../../windows/server/project-directory/employee-project-directory.mjs';
import { sortPinned } from '../../windows/server/project-directory/conversation-order.mjs';

const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const bundle = await require('esbuild').build({
  entryPoints: [new URL('../shared/features/project-directory/model/conversationDirectory.ts', import.meta.url).pathname],
  bundle: true, platform: 'node', format: 'cjs', write: false, loader: { '.css': 'empty' },
});
globalThis.window = { location: { search: "" } };
const loaded = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(loaded, loaded.exports, require);
const { buildConversationDirectory } = loaded.exports;
let list;
registerConversationTools({
  deps: { projectRoot: '/nonexistent/employee-order-test' }, id: z.string(), threadFields: ['threadId'],
  select: row => row, register(name, description, schema, handler) {
    if (name === 'conversation_list') list = handler;
  },
});
const at = hour => '2026-12-14T' + hour + ':00:00Z';
const ids = rows => rows.filter(row => row.main).map(row => row.threadId);
async function compare({ task, compact, group, missing, reply, pins, hidden, listed } = {}) {
  const employees = ['D','B','A','C'].map(id => ({ id, mainThreadId: id }));
  const directory = createEmployeeProjectDirectory({
    registry: { list: () => employees },
    agentTasks: { directoryEntries: () => task ? [
      { employeeId: 'A', threadId: 'task', id: 'task', lastActivityAt: at(15) },
      { employeeId: 'D', threadId: 'empty', id: 'empty' },
    ] : [] },
    conversations: {
      listSessions: async () => listed ? [{threadId:'A', title:'A', latestMessageAt:at(11)}] : [],
      findSession: async id => ({
      updatedAt: at(id === 'A' ? (compact ? 14 : 10) : 12),
      messages: missing || id > 'B' ? [] : hidden && id === 'A'
        ? [{role:'user', text:'[Negus任务阶段结果 00000000-0000-0000-0000-000000000000] 阶段结果：内部', createdAt:at(19)}]
        : [{ role: 'assistant', text: '回复', createdAt: at(id === 'B' ? 12 : reply || 10) }],
    }) },
  });
  const projects = (await directory.list()).projects.filter(p => p.kind === 'employee');
  const a = projects.find(p => p.employeeId === 'A');
  if (group) {
    a.lastActivityAt = at(16);
    a.conversations.push({ id: 'room', threadId: 'room', role: 'project', lastActivityAt: at(16) });
  }
  const rows = buildConversationDirectory({ projects, statusByThread: {}, contextByThread: {},
    contextTimeByThread: compact ? { A: at(14) } : {} }, [{threadId:'A', updatedAt:at(18)}], false);
  const conversations = projects.flatMap(p => p.conversations.map(row => ({ ...row, agentId:p.employeeId })));
  const { threads } = await list({}, { conversations });
  const expected = pins ? ['D','A','B','C'] : missing || reply ? ['A','B','C','D'] : ['B','A','C','D'];
  const web = [rows.all, rows.employees].map(view => pins ? sortPinned(view, pins) : view);
  for (const view of [...web, threads]) {
    assert.deepEqual(ids(view), expected);
    assert.equal(view.find(row => row.threadId === 'A').time, missing ? null : at(listed ? 11 : reply || 10));
  }
  return rows;
}
test('main message order', () => compare());
test('independent task', () => compare({task:true}));
test('compaction alone', () => compare({compact:true}));
test('group activity', () => compare({group:true}));
test('visible reply moves main', () => compare({reply:17}));
test('hidden task notification leaves visible session summary in place', () => compare({hidden:true,listed:true}));
test('missing timestamps stay stable across aggregate changes', () => compare({missing:true,task:true,group:true,compact:true}));
test('newest pin first', async t => {
  const pins = new Map([['employee:A',1],['employee:D',2]]);
  t.mock.method(fs, 'readFile', async file => {
    assert.equal(file, '/nonexistent/employee-order-test/runtime/conversation-pins.json');
    return JSON.stringify({times: Object.fromEntries(pins)});
  });
  await compare({pins});
});
