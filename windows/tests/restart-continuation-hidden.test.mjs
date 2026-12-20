import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAgentConversationStore } from '../server/employees/agent-conversation-store.mjs';
import { createExecutionTracker } from '../server/execution/execution-tracker.mjs';
import { createFollowUpQueueService } from '../server/follow-up-queue/follow-up-queue-service.mjs';
import { messagesFromTurns } from '../server/conversations/codex-thread-history.mjs';
import { isRestartContinuation } from '../server/conversations/message-identity.mjs';
import { createSessionState, processLine } from '../server/conversations/rollout-messages.mjs';

const restartId = 'restart:job-1:thread-1:old-turn';

test('restart continuation submissions are recognized without matching real user messages', () => {
  assert.equal(isRestartContinuation(restartId), true);
  assert.equal(isRestartContinuation({ submissionId: restartId }), true);
  assert.equal(isRestartContinuation({ clientId: restartId }), true);
  assert.equal(isRestartContinuation({ submissionId: 'msg-user-1' }), false);
  assert.equal(isRestartContinuation({ text: '继续' }), false);
});

test('restart continuation does not emit accepted user events and stays out of queue and history projections', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-restart-hidden-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const stateFile = path.join(root, 'execution.json');
  const events = [];
  const first = createExecutionTracker({ stateFile, broadcast: event => events.push(event) });
  first.handleProtocolMessage({ method: 'turn/started', params: { threadId: 'thread-1', turn: { id: 'old-turn' } } });
  await first.checkpointRestart('job-1', () => false);
  await first.close();

  const execution = createExecutionTracker({ stateFile, broadcast: event => events.push(event) });
  t.after(() => execution.close());
  assert.equal(execution.getStatus('thread-1').phase, 'interrupted');
  assert.equal(execution.getStatus('thread-1').interruptionReason, 'serviceRestart');
  execution.handleProtocolMessage({
    method: 'item/started',
    params: { threadId: 'thread-1', turnId: 'old-turn', item: { type: 'userMessage', id: 'native-restart', clientId: restartId } },
  });
  assert.equal(events.some(event => event.type === 'user_message_accepted' && event.submissionId === restartId), false);
  assert.equal(execution.acceptedTurn('thread-1', restartId), 'old-turn');

  const queue = createFollowUpQueueService({
    stateFile: path.join(root, 'queue.json'),
    execution,
    conversations: { async assertSendAvailable() {}, async assertQueuedModel() {} },
    media: { resolveMany: () => [] },
    publishThreadEvent: execution.publishThreadEvent,
  });
  t.after(() => queue.close());
  const hidden = await queue.enqueue({
    threadId: 'thread-1', text: '继续', explicit: true, held: true, restartTurnId: 'old-turn',
    submissionId: restartId, stableDispatchId: restartId, fingerprint: restartId,
  });
  assert.ok(hidden);
  assert.equal(queue.findSubmission('thread-1', restartId)?.restartTurnId, 'old-turn');
  assert.deepEqual(queue.list('thread-1'), []);

  await queue.enqueue({
    threadId: 'thread-1', text: '继续', explicit: true, held: true, submissionId: 'msg-real-continue',
  });
  assert.deepEqual(queue.list('thread-1').map(item => [item.text, item.submissionId]), [['继续', 'msg-real-continue']]);
});

test('employee conversation history hides saved and new restart continuation messages but keeps a real 继续', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-restart-employee-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const historyRoot = path.join(root, 'employee-conversations');
  await fs.mkdir(historyRoot, { recursive: true });
  await fs.writeFile(path.join(historyRoot, 'conversation-c1.jsonl'), [
    JSON.stringify({ id: 'saved-restart', role: 'user', text: '继续', submissionId: restartId, createdAt: '2026-12-19T03:27:43.637Z' }),
    JSON.stringify({ id: 'real-continue', role: 'user', text: '继续', submissionId: 'msg-user-continue', createdAt: '2026-12-19T03:28:00.000Z' }),
  ].join('\n') + '\n');
  const groupRoom = {
    getAgent: id => ({ id }),
    snapshot: () => ({ agents: [], room: null }),
  };
  const store = await createAgentConversationStore({
    stateFile: path.join(root, 'employee-conversations.json'),
    historyRoot,
    groupRoom,
    roomDirectory: { get: () => null, list: () => [] },
  });
  t.after(() => store.close());
  await store.bindRuntime({
    conversationId: 'conversation-c1', agentId: 'material-notes', runtimeSessionId: 'thread-1', conversationKind: 'direct',
  });
  assert.deepEqual((await store.readMessages('conversation-c1')).map(message => message.id), ['real-continue']);

  await store.recordRuntimeEvent({
    method: 'item/completed',
    params: { threadId: 'thread-1', turnId: 'old-turn-2', item: {
      type: 'userMessage', id: 'new-restart', clientId: restartId, content: [{ type: 'text', text: '继续' }],
    } },
  });
  assert.deepEqual((await store.readMessages('conversation-c1')).map(message => message.id), ['real-continue']);

  await store.recordRuntimeEvent({
    method: 'item/completed',
    params: { threadId: 'thread-1', turnId: 'turn-3', item: {
      type: 'userMessage', id: 'new-real-continue', clientId: 'msg-user-continue-2', content: [{ type: 'text', text: '继续' }],
    } },
  });
  assert.deepEqual((await store.readMessages('conversation-c1')).map(message => message.id), ['real-continue', 'new-real-continue']);
});

test('native history projections hide restart continuation messages', () => {
  const state = createSessionState({ threadId: 'thread-1', file: 'fixture.jsonl', historyMode: 'paginated', cliVersion: '0.179.0' });
  const record = (id, clientId, text) => JSON.stringify({
    timestamp: '2026-12-19T03:27:43.637Z',
    type: 'event_msg',
    payload: {
      type: 'item_completed',
      thread_id: 'thread-1',
      turn_id: 'turn-1',
      item: { type: 'UserMessage', id, client_id: clientId, content: [{ type: 'text', text }] },
    },
  });
  processLine(state, record('native-restart', restartId, '继续'), () => null);
  processLine(state, record('native-real', 'msg-user-1', '继续'), () => null);
  assert.deepEqual(state.messages.map(message => [message.role, message.text, message.submissionId]), [['user', '继续', 'msg-user-1']]);

  const messages = messagesFromTurns([{
    id: 'turn-1', status: 'completed', items: [
      { type: 'userMessage', id: 'u-restart', clientUserMessageId: restartId, content: [{ type: 'text', text: '继续' }] },
      { type: 'agentMessage', id: 'a-1', phase: 'final_answer', text: '已完成' },
    ],
  }], () => null);
  assert.deepEqual(messages.map(message => [message.role, message.text]), [['assistant', '已完成']]);
});
