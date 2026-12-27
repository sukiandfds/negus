import { taskSourceActor } from './employee-task-access.mjs';
import { createHash } from 'node:crypto';
import { mergedHistoryPage } from '../conversations/conversation-service.mjs';
import { submissionIdOf } from '../conversations/message-identity.mjs';
import { createNativeSubagentResolver } from '../conversations/native-subagent-source.mjs';

export async function readAttributedSession(conversations, tasks, threadId, source, page, kind) {
  const reports = tasks?.taskReports?.(threadId);
  let session = await conversations.findSession(threadId, source, reports?.length ? { readOnly: page?.readOnly } : page);
  if (!session) return session;
  if (reports?.length) {
    const turns = new Set(session.messages.map(message => message.turnId));
    const visible = reports.filter(report => turns.has(report.turnId));
    session = mergedHistoryPage(session, visible, page);
  }
  return kind === 'task'
    ? tasks?.decorateTaskSession?.(threadId, session) ?? session
    : tasks?.decorateConversationSession?.(threadId, session) ?? session;
}

const identityOf = actor => ({
  authorId: actor.id, authorName: actor.name, displaySourceAgentId: actor.id,
});

const mapMessages = (session, decorate) => ({
  ...session,
  ...(Array.isArray(session.messages) ? { messages: session.messages.map(decorate) } : {}),
  ...(Array.isArray(session.upserts) ? { upserts: session.upserts.map(decorate) } : {}),
});

export function createTaskAttribution({ conversations, registry, bindings, tasksForThread, original, creatorForThread, backgroundForThread }) {
  const nativeResolver = createNativeSubagentResolver({ registry, employeeConversations: bindings });

  function* attributedInputs(threadId) {
    for (const task of tasksForThread(threadId)) {
      const creator = taskSourceActor(task.source);
      for (const input of task.inputs || []) {
        if (!input.submissionId || !input.actor?.id) continue;
        yield creator?.id === input.actor.id ? { ...input, actor: creator } : input;
      }
    }
  }

  const sourceActorFor = (threadId, submissionId) => {
    if (!submissionId) return null;
    for (const input of attributedInputs(threadId)) {
      if (input.submissionId === submissionId && input.actor.name) return identityOf(input.actor);
    }
    const actor = original.actorFor?.(threadId, submissionId);
    return actor?.id && actor.name ? identityOf(actor) : null;
  };

  const nativeSourceFor = async (threadId, session = null) => {
    let child = session;
    if (!child?.messageLookup && child?.nativeSubagent !== true && conversations?.findSession) {
      try {
        child = await conversations.findSession(threadId, 'all', { limit: 1 });
      } catch {
        child = null;
      }
    }
    if (!child?.nativeSubagent || child.threadId !== threadId) return null;
    const owner = await nativeResolver.resolve(child, {
      findSession: (parentThreadId, source, options) => conversations.findSession(parentThreadId, source, options),
    });
    return { child, owner };
  };

  // Report entries belong to the task ledger. Native replies already live in the thread.
  const taskReports = threadId => tasksForThread(threadId).flatMap(task => {
    if (!task.runtime?.turnId || !task.progress) return [];
    return task.progress.filter(step => step.phase === 'external' && step.actor?.id).map(step => ({
      id: step.id, role: 'user', turnId: task.runtime.turnId, text: step.text, createdAt: step.createdAt,
      ...identityOf(step.actor),
    }));
  });

  const actorRevisionFor = async threadId => {
    const inputs = Array.from(attributedInputs(threadId), input =>
      [input.submissionId, input.actor.id, input.actor.name]);
    const native = await nativeSourceFor(threadId);
    const nativeIdentity = native
      ? {
          source: native.owner ? 'employee' : 'unknown',
          employeeId: native.owner?.employee?.id || '',
          employeeName: native.owner?.employee?.name || '',
          parentThreadId: native.child.parentThreadId || '',
        }
      : null;
    const reports = taskReports(threadId).map(step => [step.id, step.turnId]);
    if (!inputs.length && !nativeIdentity && !reports.length) return '';
    return createHash('sha256').update(JSON.stringify({
      inputs: inputs.sort((a, b) => a[0].localeCompare(b[0])),
      nativeIdentity, reports,
    })).digest('hex').slice(0, 16);
  };

  const taskOrigin = session => {
    const creatorName = !session.nativeSubagent && creatorForThread?.(session.threadId);
    return creatorName ? { ...session, createdBy: 'assistant', creatorName } : session;
  };

  const taskSummary = summary => {
    const session = taskOrigin(summary);
    const route = backgroundForThread?.(session.threadId);
    if (!route?.model) return session;
    const settings = conversations.taskModelSettings?.(session.threadId) || route;
    return { ...session, conversationKind: 'task', ...settings };
  };

  const decorateTaskSession = (threadId, session) => {
    if (!session) return session;
    const actors = new Map();
    for (const input of attributedInputs(threadId)) actors.set(input.submissionId, input.actor);
    return mapMessages(taskSummary(session), message => {
      if (message.role !== 'user') return message;
      const submissionId = submissionIdOf(message);
      const actor = actors.get(submissionId) || original.actorFor?.(threadId, submissionId);
      return actor ? { ...message, ...identityOf(actor) } : message;
    });
  };

  const decorateConversationSession = async (threadId, session) => {
    if (!session) return session;
    const native = await nativeSourceFor(threadId, session);
    if (!native) return decorateTaskSession(threadId, session);
    const identity = identityOf(native.owner?.employee || { id: 'native-subagent:unknown', name: '来源待确认' });
    const completePrefix = session.hasMore !== true
      || (Number.isSafeInteger(session.messageCount) && session.messageCount === session.messages?.length);
    let decoratedFirstUser = false;
    const decorateNative = message => {
      if (!completePrefix || decoratedFirstUser || message?.role !== 'user') return message;
      decoratedFirstUser = true;
      return { ...message, ...identity };
    };
    return {
      ...mapMessages(session, decorateNative),
      nativeSubagent: true,
      parentThreadId: native.child.parentThreadId || null,
    };
  };

  return { taskOrigin, taskSummary, decorateTaskSession, decorateConversationSession, taskReports, sourceActorFor, actorRevisionFor };
}
