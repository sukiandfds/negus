import { contentPreview } from "./content-preview.mjs";
import { receiptMatches } from "./message-identity.mjs";
import { latestAssistantReplyAtFromRollout } from "./rollout-summary.mjs";
import { nativePages } from "../execution/native-pages.mjs";
import { latestRolloutFile } from './rollout-file.mjs';
import fs from "node:fs/promises";
import { previewText } from "./content-blocks.mjs";
import { messagesFromTurns, readRecentThreadPage } from "./codex-thread-history.mjs";
import { readJsonFile } from "../persistence/json-file.mjs";
import { conversationSourceRevision } from "./conversation-version-store.mjs";
import { readTopics } from "../status-panel/topics.mjs";
import { threadNotLoaded } from "./native-resume.mjs";

const sourceFromThread = (thread) => thread.source === "cli" && thread.cliVersion === "0.122.0" ? "happy" : "codex";

const isoFromUnixSeconds = (value) => {
  if (value === null || value === undefined) return "";
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return "";
  const date = new Date(seconds * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
};

const latestMessageTime = (messages, fallback) => {
  let latest = fallback ? Date.parse(fallback) : -Infinity;
  for (const message of messages) {
    const time = Date.parse(message.createdAt || "");
    if (time > latest) latest = time;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : fallback;
};

const sessionTime = (value) => {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : 0;
};

const cleanAutoTitle = (value) => {
  let title = String(value || "").replace(/\s+/gu, " ").trim();
  try { title = JSON.parse(title)?.title || title; } catch {}
  title = String(title).replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/gu, "").replace(/[。.!！?？]+$/gu, "").trim();
  return [...title].slice(0, 36).join("");
};

const pagedRead = ({ cursor, before, limit }) =>
  cursor !== undefined || (before === undefined && Number.isSafeInteger(limit) && limit > 0);

export function createNativeHistory({
  client, projectRoot, projectRoots, autoTitleStateFile, publicThreadIdForNative, registerMedia,
  assertAccessibleThread, threadCache, freshThreadRuntime, historyFallback,
}) {
  const previewCache = new Map();
  const initialTopicTitleEligible = new Set();
  const autoTitles = new Map();
  let autoTitlesLoading;

  const loadAutoTitles = () => {
    if (!autoTitleStateFile) return;
    return autoTitlesLoading ??= readJsonFile(autoTitleStateFile, {}).then(state => {
      for (const [threadId, value] of Object.entries(state?.titles || {})) {
        const title = cleanAutoTitle(value?.title);
        if (title) autoTitles.set(threadId, title);
      }
    }).catch(error => {
      autoTitlesLoading = null;
      throw error;
    });
  };

  const applyInitialTopicTitle = async (threadId) => {
    if (!initialTopicTitleEligible.has(threadId)) return;
    const thread = await readThreadMetadata(threadId).catch(() => null);
    if (!thread || (thread.name?.trim() && thread.name.trim() !== `新对话 · ${threadId.slice(-6)}`)) {
      initialTopicTitleEligible.delete(threadId);
      return;
    }
    const topic = (await readTopics(projectRoot, publicThreadIdForNative(threadId))).find(item => item?.title?.trim());
    if (!topic?.title?.trim()) return;
    const title = cleanAutoTitle(topic.title);
    if (!title || !initialTopicTitleEligible.delete(threadId)) return;
    await client.request('thread/name/set', { threadId, name: title });
    const cached = threadCache.get(threadId) || thread;
    threadCache.set(threadId, { ...cached, name: title });
    return title;
  };

  const listThreads = async ({ archived = false } = {}) => {
    const threads = [];
    for (const cwd of projectRoots) {
      const page = await nativePages(client, "thread/list", {
        cwd, cursor: null, sortKey: "updated_at", sortDirection: "desc",
        sourceKinds: ["cli", "vscode", "exec", "appServer", "unknown", "subAgent", "subAgentReview", "subAgentCompact", "subAgentThreadSpawn", "subAgentOther"],
        ...(archived ? { archived } : {}),
      }, { timeoutMs: null });
      threads.push(...page);
    }
    for (const thread of threads) threadCache.set(thread.id, thread);
    return threads;
  };

  const archivedFromThread = (thread) => {
    if (thread?.archived === true) return true;
    const threadPath = String(thread?.path || "").replaceAll("\\", "/").toLowerCase();
    return threadPath.includes("/archived_sessions/") || threadPath.endsWith("/archived_sessions");
  };

  const summaryFromThread = (thread, archived = archivedFromThread(thread)) => ({
    threadId: thread.id,
    source: sourceFromThread(thread),
    title: thread.name?.trim() || autoTitles.get(thread.id)
      || cleanAutoTitle(thread.preview) || `新对话 · ${thread.id.slice(-6)}`,
    updatedAt: isoFromUnixSeconds(thread.updatedAt),
    messageCount: null,
    latestUser: "",
    latestAssistant: "",
    archived,
    forkedFromId: thread.forkedFromId || null,
    parentThreadId: thread.parentThreadId
      || thread.source?.subAgent?.thread_spawn?.parent_thread_id
      || thread.source?.subagent?.thread_spawn?.parent_thread_id
      || null,
    nativeSubagent: Boolean(thread.source && typeof thread.source === 'object'
      && (Object.hasOwn(thread.source, 'subAgent') || Object.hasOwn(thread.source, 'subagent'))),
    cwd: thread.cwd || null,
    ...(thread.model ? { model: thread.model } : {}),
  });

  const summarizeThreads = async (threads, source = "all", archived = false) => {
    await loadAutoTitles();
    const volumes = new Map();
    const summaries = await Promise.all(threads
      .filter((thread) => source === "all" || sourceFromThread(thread) === source)
      .map(async (thread) => {
        const summary = summaryFromThread(thread, archived);
        const file = await latestRolloutFile(thread.path, volumes).catch(() => null);
        if (file) summary.sourceRevision = await fs.stat(file).then(conversationSourceRevision).catch(() => undefined);
        const cached = previewCache.get(thread.id);
        const latest = summary.sourceRevision && cached?.revision === summary.sourceRevision
          ? cached.latest : await latestAssistantReplyAtFromRollout(file, false, true, true);
        if (summary.sourceRevision) previewCache.set(thread.id, { revision: summary.sourceRevision, latest });
        if (latest) Object.assign(summary, latest, { latestMessageAt: latest.updatedAt });
        return summary;
      }));
    return summaries.sort((left, right) => sessionTime(right.updatedAt) - sessionTime(left.updatedAt));
  };
  const listSessions = async (source = "all", archived = false) => summarizeThreads(await listThreads({ archived }), source, archived);

  const detailFromMessages = (thread, messages, {
    messageCount = messages.length,
    hasMore = false,
    nextBefore = null,
    nextCursor = null,
    preferMessageUpdatedAt = false,
  } = {}) => {
    const latestUser = messages.findLast((item) => item.role === "user")?.text || "";
    const latestAssistant = messages.findLast((item) => item.role === "assistant")?.text || "";
    const summary = summaryFromThread(thread);
    const updatedAt = preferMessageUpdatedAt ? latestMessageTime(messages, summary.updatedAt) : summary.updatedAt;
    return {
      ...summary,
      updatedAt,
      messageCount,
      latestUser: previewText(contentPreview({text: latestUser}), 260),
      latestAssistant: previewText(contentPreview({text: latestAssistant}), 260),
      messages,
      hasMore,
      nextBefore,
      nextCursor,
    };
  };

  const readThreadMetadata = async (threadId) => {
    const cached = threadCache.get(threadId);
    if (cached) return cached;
    const result = await client.request("thread/read", { threadId, includeTurns: false });
    if (!result?.thread) throw new Error("Codex did not return the requested thread");
    threadCache.set(result.thread.id, result.thread);
    return result.thread;
  };

  // Native pages consist of whole turns. Keep the page start and boundary ID when a turn spans the cut.
  const readMessagePage = async (threadId, limit, cursor, beforeMessageId) => {
    let start = cursor, anchor = beforeMessageId, size = limit;
    if (cursor?.startsWith('messages:')) {
      try {
        [start, anchor, size] = JSON.parse(cursor.slice(9));
        if (!(start === null || typeof start === 'string') || !anchor || typeof anchor !== 'string'
          || !Number.isSafeInteger(size) || size < 1 || size > 200) throw new Error();
      } catch { throw Object.assign(new Error('历史分页位置已变化，请刷新对话后重试'), { statusCode: 409 }); }
    }
    const seen = new Set();
    let messages = [];
    do {
      if (seen.has(start)) throw Object.assign(new Error('历史分页游标重复，请刷新对话后重试'), { statusCode: 409 });
      seen.add(start);
      const page = await readRecentThreadPage({ client, threadId, limit: size, cursor: start, registerMedia });
      const end = anchor ? page.messages.findIndex(item => item.id === anchor || item.itemId === anchor) : page.messages.length;
      if (end >= 0) {
        anchor = null;
        const offset = Math.max(0, end - (limit - messages.length));
        messages = [...page.messages.slice(offset, end), ...messages];
        if (offset) return { messages, nextCursor: 'messages:' + JSON.stringify([start ?? null, messages[0].id, size]) };
        if (messages.length >= limit) return { messages, nextCursor: page.nextCursor };
      }
      start = page.nextCursor;
    } while (start);
    if (anchor) throw Object.assign(new Error('历史分页位置已变化，请刷新对话后重试'), { statusCode: 409 });
    return { messages, nextCursor: null };
  };

  const readNativeSession = async (threadId, source = "all", { before, beforeMessageId, cursor, limit } = {}) => {
    await loadAutoTitles();
    const cached = threadCache.get(threadId);
    if (cached && source !== "all" && sourceFromThread(cached) !== source) return null;

    // A bounded native page avoids expanding the complete rollout history for the common Web request.
    // Numeric `before` remains the legacy JSONL/app-server fallback contract.
    if (beforeMessageId || pagedRead({ before, cursor, limit })) {
      let thread;
      try {
        thread = await assertAccessibleThread(await readThreadMetadata(threadId));
        if (source !== "all" && sourceFromThread(thread) !== source) return null;
        const page = await readMessagePage(threadId, limit || 60, cursor, beforeMessageId);
        const session = detailFromMessages(thread, page.messages, {
          messageCount: null,
          hasMore: Boolean(page.nextCursor),
          nextCursor: page.nextCursor,
          preferMessageUpdatedAt: before === undefined && cursor === undefined,
        });
        if (!cursor && !beforeMessageId && !session.messages.length) {
          const fallback = await historyFallback?.(threadId, source, { before, beforeMessageId, cursor, limit });
          if (fallback) return fallback;
        }
        return session;
      } catch (error) {
        if (cursor !== undefined || error?.statusCode === 403 || !threadNotLoaded(error)) throw error;
        const fallback = await historyFallback?.(threadId, source, { before, beforeMessageId, cursor, limit });
        if (fallback) return fallback;
        if (thread) return detailFromMessages(thread, [], { messageCount: 0 });
        throw error;
      }
    }

    const result = await client.request("thread/read", { threadId, includeTurns: true });
    const thread = await assertAccessibleThread(result.thread);
    if (source !== "all" && sourceFromThread(thread) !== source) return null;
    threadCache.set(thread.id, thread);
    const messages = messagesFromTurns(thread.turns, registerMedia);
    const end = Math.min(Number.isSafeInteger(before) ? before : messages.length, messages.length);
    const start = limit ? Math.max(0, end - limit) : 0;
    return detailFromMessages(thread, messages.slice(start, end), {
      messageCount: messages.length,
      hasMore: start > 0,
      nextBefore: start || null,
      preferMessageUpdatedAt: before === undefined,
    });
  };

  const findSession = async (threadId, source = "all", options = {}) => {
    // Newly created threads have no persisted turns to read yet.
    if (freshThreadRuntime.has(threadId) && threadCache.has(threadId)) {
      return detailFromMessages(threadCache.get(threadId), [], { messageCount: 0 });
    }
    // Paged history is already read-only; never expand it into a complete rollout.
    if (options.beforeMessageId || pagedRead(options)) {
      return readNativeSession(threadId, source, options);
    }
    let session;
    try {
      session = await readNativeSession(threadId, source, options);
    } catch (error) {
      // Refused reads must never reach the history fallback.
      if (!historyFallback || error?.statusCode === 403) throw error;
      const fallback = await historyFallback(threadId, source, options);
      if (!fallback) throw error;
      return fallback;
    }
    // A successful empty native read can mean the thread is not loaded, not
    // that its persisted history is empty. Recheck only this store's owner.
    if (historyFallback && session && Array.isArray(session.messages) && session.messages.length === 0) {
      const fallback = await historyFallback(threadId, source, options);
      if (fallback?.messages?.length) return fallback;
    }
    if (historyFallback && session?.messages.some((message) => (message.role === 'user' || message.phase === "commentary") && !message.createdAt)) {
      const history = await historyFallback(threadId, source, { includeEventTimes: true }).catch(() => null);
      session.messages = session.messages.map((message) => {
        if (message.createdAt || (message.role !== 'user' && message.phase !== 'commentary')) return message;
        const matches = message.role === 'user'
          ? (history?.userMessageEvents || []).filter(item => receiptMatches(message, item))
          : (history?.messages || []).filter(item => item.itemId && item.itemId === message.itemId && item.createdAt);
        const times = [...new Set(matches.map(item => item.createdAt).filter(Boolean))];
        return times.length === 1 ? { ...message, createdAt: times[0] } : message;
      });
    }
    return session;
  };

  return {
    listSessions, summarizeThreads, findSession, summaryFromThread,
    initialTopicTitleEligible, applyInitialTopicTitle,
  };
}
