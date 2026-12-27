import { interruptTurn } from "../execution/protocol.mjs";
import path from 'node:path';
import fs from 'node:fs/promises';
import { removeTransferredThread, setTransferredProvider } from '../models/provider-transfer.mjs';
import { latestRolloutFile } from './rollout-file.mjs';
import { finalModelError } from '../models/model-execution-records.mjs';
import { containsSubmittedInput, mergeIdentified } from './message-identity.mjs';
import { paginateRolloutSession } from './jsonl-conversation-store.mjs';
import { startTurn } from '../execution/protocol.mjs';
import { updateTopicFromEvent } from '../status-panel/topics.mjs';

// Both public single-chat entrances start without a rollout or inherited input.
export async function startDirectHandoff({ previous, start, discard, register }) {
  const fresh = await start();
  const id = fresh?.threadId || fresh?.thread?.id;
  if (!id || id === previous.threadId) throw Error('未创建新的运行会话，请重试');
  try { await register(id, previous, fresh); }
  catch (error) {
    await discard(id).catch(() => {});
    throw error;
  }
}

// History is a read-side view. No old rollout path is used to start a turn.
export async function readDirectHistory(read, segments, active, source, options = {}) {
  const all = [...segments, active];
  const parts = (await Promise.all(all.map(({ providerId, threadId, path }) =>
    read(providerId, threadId, source, { metadataOnly: options.metadataOnly, includeEventTimes: options.includeEventTimes, historyFile: path })))).filter(Boolean);
  if (!parts.length) return null;
  const last = parts.at(-1);
  const sourceRevision = parts.map(part => part.sourceRevision).filter(Boolean).join('|') || null;
  if (options.metadataOnly) return { ...last, paths: parts.flatMap(part => part.paths || [part.path].filter(Boolean)), sourceRevision };
  const messages = mergeIdentified(parts.flatMap(part => part.messages), (previous, latest) =>
    previous.submissionId && !latest.submissionId ? { ...latest, submissionId: previous.submissionId } : latest)
    .map((message, sequence) => ({ ...message, sequence }));
  const session = { ...last, messages, messageCount: messages.length, sourceRevision };
  if (options.includeEventTimes) session.userMessageEvents = parts.flatMap(part => part.userMessageEvents || []);
  return paginateRolloutSession(session, options);
}

// On a brand-new thread, a turn/started event proves native acceptance even
// when the RPC response is lost. Only observe while its first input is issued.
export async function startDirectTurn(client, params, { topics, publicThreadId = params.threadId,
  firstHandoff, nativeThreadId = params.threadId, assertExecution, onDispatch } = {}) {
  if (!topics) {
    assertExecution?.();
    onDispatch?.();
    return startTurn(client, params);
  }
  if (firstHandoff) {
    const { thread } = await client.request('thread/read', { threadId: params.threadId, includeTurns: true });
    const previous = thread?.turns || [];
    const duplicate = previous.find(turn => containsSubmittedInput(turn.items, params.clientUserMessageId));
    if (duplicate) return { turn: duplicate };
    // Also covers a restart between native acceptance and saving its receipt.
    if (previous.some(turn => turn.items?.some(item => item.type === 'userMessage'))) firstHandoff = false;
  }
  const topic = await topics.prepare(publicThreadId, firstHandoff);
  params.additionalContext = {
    ...params.additionalContext,
    'negus.topics': topic.context,
    ...(topic.current && { 'negus.currentGoal': topic.current }),
    'negus.topicRecall': topic.recall,
    ...(firstHandoff && { 'negus.conversationHandoff': topic.handoff }),
  };
  let accepted, result;
  const early = [];
  const unsubscribe = (client.nativeClient || client).subscribe(({ method, params: event }) => {
    if (event?.threadId !== nativeThreadId) return;
    if (firstHandoff && event.turn?.id && ['turn/started', 'turn/completed'].includes(method)) accepted = event.turn;
    if (method === 'item/completed' || method === 'turn/completed') early.push({ method, event });
  });
  try {
    assertExecution?.();
    onDispatch?.();
    try { result = await startTurn(client, params); }
    catch (error) {
      if (!accepted) throw error;
      result = { turn: accepted };
    }
    const turnId = result?.turn?.id || result?.turnId;
    topics.bind(publicThreadId, turnId, topic.draft);
    for (const { method, event } of early) {
      if (turnId && (event.turn?.id || event.turnId || event.item?.turnId) === turnId)
        updateTopicFromEvent(topics, publicThreadId, method, event);
    }
    return result;
  } catch (error) {
    await topics.abandon(topic.draft);
    throw error;
  } finally { unsubscribe(); }
}

const canonicalPath = async file => file && fs.realpath(file).catch(() => path.resolve(file));

// Legacy group runtime transfer. Direct conversations use startDirectHandoff.
export async function transferConversationThread({ source, target, providers, threadId, nextThreadId = threadId, route, reasoningEffort = "", config, instructions, policy, sourceInfo, resume }) {
  let thread = sourceInfo;
  if (!thread) try { ({ thread } = await source.request('thread/read', { threadId, includeTurns: false })); }
  catch (error) {
    if (!/thread not loaded/i.test(String(error.message))) throw error;
    ({ thread } = await source.request('thread/resume', { threadId, persistExtendedHistory: true, ...policy }));
  }
  if (thread?.status?.type === 'active') throw Object.assign(new Error('对话正在处理消息，不能修改配置'), { statusCode: 409 });
  if (!thread?.path || !path.isAbsolute(thread.path) || !thread.cwd) throw Error('无法找到原对话记录，未切换配置');
  const native = !resume && route.modelProviderId === 'current' ? (await target.request('config/read', { cwd: thread.cwd })).config : {};
  const modelProvider = !resume && route.modelProviderId === 'current' ? native.model_provider || 'openai' : route.modelProviderId;
  const fresh = nextThreadId !== threadId;
  if (!fresh && source) await source.request('thread/unsubscribe', { threadId });
  let resumed = false;
  let info;
  const discard = async () => {
    if (resumed || fresh) await target.request('thread/unsubscribe', { threadId: nextThreadId }).catch(() => {});
    if (!fresh || !info?.path || path.resolve(info.path) === path.resolve(thread.path)) return;
    const files = new Set([info.path, await latestRolloutFile(info.path)]);
    for (const file of files) {
      await removeTransferredThread(file, nextThreadId).catch(() => {});
      await fs.rm(file, { force: true }).catch(() => {});
    }
  };
  try {
    info = providers.prepareResumeFile ? await providers.prepareResumeFile(route.modelProviderId,
      fresh ? { ...thread, path: await latestRolloutFile(thread.path) } : thread,
      new Set(), fresh ? { threadId: nextThreadId } : undefined) : thread;
    // A prior visit to this provider may still have this thread cached.
    if (!fresh && !resume) await target.request('thread/unsubscribe', { threadId });
    await setTransferredProvider(info.path, thread.path, threadId, modelProvider, nextThreadId, {
      model: route.model, reasoningEffort, bindCopiedPath: Boolean(resume),
    });
    if (resume) {
      await resume(nextThreadId, { ...info, model: route.model, modelProvider: route.modelProviderId === 'current' ? undefined : route.modelProviderId, reasoningEffort, strictPath: true });
      if (target) {
        resumed = true;
        providers.assertChannelAvailable?.(route.modelProviderId);
        await compactHandoff(target, nextThreadId);
      }
      return info;
    }
    const result = await target.request('thread/resume', {
      threadId: nextThreadId, path: info.path, cwd: thread.cwd, model: route.model, modelProvider,
      config, developerInstructions: instructions, excludeTurns: fresh, persistExtendedHistory: true, ...policy,
    });
    resumed = true;
    if (result.thread?.id !== nextThreadId || await canonicalPath(result.thread.cwd) !== await canonicalPath(thread.cwd)
      || (fresh && await canonicalPath(result.thread.path) !== await canonicalPath(info.path))) {
      throw Error('原对话恢复校验失败，未切换配置');
    }
    if (!fresh) return result;
    providers.assertChannelAvailable?.(route.modelProviderId);
    await compactHandoff(target, nextThreadId);
    return { ...result, discard };
  } catch (error) {
    await discard();
    throw error;
  }
}

// A compact request acknowledges scheduling. Wait for the native turn before sending.
async function compactHandoff(client, threadId) {
  const { promise, resolve, reject } = Promise.withResolvers();
  void promise.catch(() => {});
  let turnId;
  const unsubscribe = client.subscribe(({ method, params }) => {
    if (params?.threadId !== threadId) return;
    if (method === 'turn/started') turnId ||= params.turn?.id;
    if (turnId && (params.turn?.id || params.turnId) === turnId && finalModelError(method, params)) {
      reject(Object.assign(new Error(params.error.message || '对话接续失败，请重试'), params.error));
      return;
    }
    if (method !== 'turn/completed' || (turnId && params.turn?.id !== turnId)) return;
    if (params.turn?.status === 'completed') resolve();
    else reject(Object.assign(new Error(params.turn?.error?.message || '对话接续失败，请重试'), params.turn?.error));
  });
  const timer = setTimeout(() => {
    if (turnId) void interruptTurn(client, threadId, turnId).catch(() => {});
    reject(new Error('对话接续超时，请重试'));
  }, 120000);
  try {
    await client.request('thread/compact/start', { threadId });
    await promise;
  } finally {
    clearTimeout(timer);
    unsubscribe();
  }
}
