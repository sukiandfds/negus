import test from 'node:test';
import assert from 'node:assert/strict';
import { employeeSessions } from '../server/employees/sessions.mjs';

test('employee history reads only registered predecessors and the active thread once', async () => {
  const employee = { mainThreadId: 'main', runtimeThreadIds: ['second', 'active'],
    historySegments: ['main', 'second', 'foreign', 'active'].map(threadId => ({ threadId })) };
  const calls = [];
  const sessions = employeeSessions({
    registry: { require: () => employee },
    readSavedHistory: async (_, id) => {
      calls.push(id);
      if (id === 'foreign') throw Error('foreign project');
      return { sourceRevision: id };
    },
  });
  const info = await sessions.getPanelHistoryInfo('employee');
  assert.deepEqual(calls, ['main', 'second', 'active']);
  assert.equal(info.sourceRevision, 'main|second|active');
});
