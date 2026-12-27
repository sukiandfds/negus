import { paginateRolloutSession } from './jsonl-conversation-store.mjs';
import { isVisibleTaskMessage } from './content-preview.mjs';
export const mergeSupplementalMessages = (session, supplemental = []) => {
  if (!session || !supplemental.length) return session;
  const seen = new Set();
  const combined = [...session.messages, ...supplemental]
    .filter((message) => {
      if (!message?.id || seen.has(message.id)) return false;
      seen.add(message.id);
      return true;
    })
    .map((message, index) => ({ message, index, timestamp: Date.parse(message.createdAt || "") }))
    .sort((left, right) => {
      const leftTime = Number.isFinite(left.timestamp) ? left.timestamp : Number.MIN_SAFE_INTEGER + left.index;
      const rightTime = Number.isFinite(right.timestamp) ? right.timestamp : Number.MIN_SAFE_INTEGER + right.index;
      return leftTime - rightTime || left.index - right.index;
    })
    .map(({ message }) => message);
  const latestUser = combined.findLast(message => message.role === "user")?.text || session.latestUser;
  const latestAssistant = combined.findLast(message => message.role === "assistant")?.text || session.latestAssistant;
  const latest = combined.at(-1)?.createdAt;
  const previous = Date.parse(session.updatedAt || "");
  const updatedAt = Date.parse(latest || "") > (Number.isFinite(previous) ? previous : -Infinity) ? latest : session.updatedAt;
  return {
    ...session,
    messages: combined,
    latestUser,
    latestAssistant,
    updatedAt,
    messageCount: session.hasMore ? session.messageCount : combined.length,
  };
};

export function mergedHistoryPage(session, supplemental, page, { visibleOnly, messageId } = {}) {
  const merged = mergeSupplementalMessages(session, supplemental);
  // Internal readers also use the unfiltered transcript for copying and reverting turns.
  if (!visibleOnly) return paginateRolloutSession(merged, page);
  const messages = merged.messages.filter(isVisibleTaskMessage);
  const result = paginateRolloutSession({ ...merged, messages, messageCount: messages.length,
    hasMore: false, nextCursor: null, nextBefore: null }, page);
  const offset = result.nextBefore ?? 0;
  if (messageId) {
    const sequence = messages.findIndex(message => message.id === messageId);
    result.messages = sequence < 0 ? [] : [{ ...messages[sequence], sequence }];
  } else result.messages = result.messages.map((message, index) => ({ ...message, sequence: offset + index }));
  return result;
}

const sessionFromSupplementalMessages = (threadId, messages) => {
  const latestUser = [...messages].reverse().find((message) => message.role === "user")?.text || "";
  const latestAssistant = [...messages].reverse().find((message) => message.role === "assistant")?.text || "";
  const updatedAt = messages.reduce((latest, message) => {
    const value = Date.parse(message.createdAt || "");
    const latestValue = Date.parse(latest || "");
    return Number.isFinite(value) && (!Number.isFinite(latestValue) || value > latestValue) ? message.createdAt : latest;
  }, "");
  return {
    threadId,
    source: "codex",
    title: latestUser.slice(0, 80) || "Negus Image",
    updatedAt,
    messageCount: messages.length,
    latestUser,
    latestAssistant,
    archived: false,
    forkedFromId: null,
    messages,
    hasMore: false,
    nextBefore: null,
    nextCursor: null,
  };
};

const withImageRevision = (base, images) => images ? `${base || ''}|images:${images}` : base;

const mergeSupplementalSessions = (sessions = [], supplemental = []) => {
  const byId = new Map(sessions.map((session) => [session.threadId, session]));
  for (const { imageRevision, ...extra } of supplemental) {
    const session = byId.get(extra.threadId);
    const sourceRevision = imageRevision ? withImageRevision(session?.sourceRevision, imageRevision) : null;
    if (!session) {
      byId.set(extra.threadId, { ...extra, sourceRevision });
      continue;
    }
    const supplementalIsNewer = Date.parse(extra.updatedAt || "") > Date.parse(session.updatedAt || "");
    const untitled = !session.title || session.title === "未命名会话";
    byId.set(extra.threadId, {
      ...session, sourceRevision,
      title: untitled ? extra.title : session.title,
      updatedAt: supplementalIsNewer ? extra.updatedAt : session.updatedAt,
      latestUser: supplementalIsNewer ? extra.latestUser : session.latestUser,
      latestAssistant: supplementalIsNewer ? extra.latestAssistant : session.latestAssistant,
      messageCount: Number.isSafeInteger(session.messageCount)
        ? session.messageCount + extra.messageCount
        : session.messageCount,
    });
  }
  return [...byId.values()].sort((left, right) => Date.parse(right.updatedAt || "") - Date.parse(left.updatedAt || ""));
};

const mergeFallbackSessions = (primary = [], fallback = []) => {
  const byId = new Map(fallback.map((session) => [session.threadId, session]));
  for (const session of primary) {
    const fallbackSession = byId.get(session.threadId);
    const newer = fallbackSession?.latestMessageAt && fallbackSession.latestMessage && (!session.latestMessage ||
      Date.parse(fallbackSession.latestMessageAt) > Date.parse(session.latestMessageAt || session.updatedAt));
    byId.set(session.threadId, {
      ...fallbackSession,
      ...session,
      ...(newer && {
        latestMessage: fallbackSession.latestMessage, latestMessageAt: fallbackSession.latestMessageAt,
        updatedAt: fallbackSession.updatedAt, sourceRevision: fallbackSession.sourceRevision,
      }),
      cwd: session.cwd || fallbackSession?.cwd || null,
    });
  }
  return [...byId.values()].sort((left, right) => Date.parse(right.updatedAt || "") - Date.parse(left.updatedAt || ""));
};

export const createConversationService = ({ primary, fallback, contentVersionStore, supplementalMessages }) => {
  const inFlightFinds = new Map();
  const missingThreadPattern = /(?:thread|conversation|session).*(?:not found|does not exist|unknown)|no persisted turns/iu;

  const findSession = (...args) => {
    const key = JSON.stringify({
      threadId: String(args[0] || ""),
      source: String(args[1] || "all"),
      options: args[2] || {},
    });
    const existing = inFlightFinds.get(key);
    if (existing) return existing;

    const request = (async () => {
      const threadId = String(args[0] || "");
      const options = args[2] || {};
      const recentWindow = !options.messageId && options.before === undefined && options.cursor === undefined && !options.beforeMessageId;
      let session;
      const images = supplementalMessages?.revision ? await supplementalMessages.revision(threadId) : '';
      let supplemental = null;
      // Supplemental histories retain their full merge and identity resolution.
      const readOptions = options.messageId && (images || (supplementalMessages && !supplementalMessages.revision)) ? { readOnly: options.readOnly } : options;
      try {
        // Supplemental image messages participate in the same anchor and page boundary.
        session = images && options.limit
          ? await primary.findSession(threadId, args[1], { ...options, before: undefined, beforeMessageId: undefined, cursor: undefined, limit: undefined })
          : await primary.findSession(args[0], args[1], readOptions);
      } catch (error) {
        // A fresh Codex thread may only hold Negus image records so far; paged
        // reads skip the JSONL fallback, so serve those records instead of failing.
        if (!supplementalMessages || (!recentWindow && !images) || !missingThreadPattern.test(String(error?.message || error))) throw error;
        supplemental = await supplementalMessages.list(threadId);
        if (!supplemental.length) throw error;
        session = null;
      }
      if (supplementalMessages && (recentWindow || images || (options.messageId && !supplementalMessages.revision))) {
        supplemental ??= await supplementalMessages.list(threadId);
        session = session
          ? mergeSupplementalMessages(session, supplemental)
          : supplemental.length ? sessionFromSupplementalMessages(threadId, supplemental) : null;
      }
      if (session && images) session = paginateRolloutSession({ ...session,
        sourceRevision: withImageRevision(session.sourceRevision, images) }, options);
      if (session && !images && supplemental?.length) session = { ...session, sourceRevision: null };
      if (!session || !contentVersionStore) return session;
      if (!recentWindow) return contentVersionStore.decorate(threadId, session);
      return contentVersionStore.sync(threadId, session, {
        requestedVersion: options.contentVersion,
        incremental: Number.isSafeInteger(options.contentVersion),
      });
    })();
    inFlightFinds.set(key, request);
    void request.finally(() => {
      if (inFlightFinds.get(key) === request) inFlightFinds.delete(key);
    }).catch(() => {});
    return request;
  };

  const listSessions = async (...args) => {
    const primaryList = Promise.resolve().then(() => primary.listSessions(...args));
    const covered = primaryList.then(rows => new Map(rows.filter(row => row.latestMessage && row.sourceRevision)
      .map(row => [primary.nativeListId?.(row.threadId) ?? row.threadId, row.sourceRevision])), () => new Map());
    const localList = Promise.resolve().then(() => fallback.listSessions(args[0], args[1], covered));
    const results = await Promise.allSettled([primaryList, localList]);
    if (results.every(result => result.status === 'rejected')) throw results[0].reason;
    const [indexed, local] = results.map(result => {
      if (result.status === 'fulfilled') return result.value;
      console.warn(`[conversation-list] Source unavailable: ${result.reason?.message}`);
      return [];
    });
    const sessions = mergeFallbackSessions(indexed, primary.fallbackSummaries?.(local) ?? local);
    const source = String(args[0] || "all");
    const archived = Boolean(args[1]);
    if (!supplementalMessages?.listSessions || archived || source === "happy") return sessions;
    const images = await supplementalMessages.listSessions();
    return mergeSupplementalSessions(sessions, images.filter(row => !primary.taskMetadata?.(row.threadId)?.archived));
  };

  const sendMessage = async (threadId, text, attachments = [], submissionId = "") => {
    try {
      return { ...(await primary.sendMessage(threadId, text, attachments, submissionId)), threadId };
    } catch (error) {
      if (!missingThreadPattern.test(String(error?.message || error))
        || !supplementalMessages?.migrationContext
        || !supplementalMessages?.markMigrated) throw error;
      const legacy = await supplementalMessages.migrationContext(threadId);
      if (!legacy?.attachments?.length) throw error;
      const created = await primary.createSession();
      const nextThreadId = created?.threadId;
      if (!nextThreadId) throw new Error("Codex did not return a thread for legacy image migration");
      const mergedAttachments = [...attachments];
      const knownPaths = new Set(mergedAttachments.map((attachment) => attachment.path));
      for (const attachment of legacy.attachments) {
        if (!knownPaths.has(attachment.path)) mergedAttachments.push(attachment);
      }
      const result = await primary.sendMessage(nextThreadId, text, mergedAttachments, submissionId);
      await supplementalMessages.markMigrated(threadId, nextThreadId);
      return { ...result, threadId: nextThreadId, migratedFromThreadId: threadId };
    }
  };

  return {
    listSessions,
    searchThreads: (...args) => primary.searchThreads(...args),
    createSession: (...args) => primary.createSession(...args),
    applyInitialTopicTitle: id => primary.applyInitialTopicTitle?.(id),
    renameSession: (...args) => primary.renameSession(...args),
    findSession,
    createCopy: (_ownerId, ...args) => primary.createReadOnlyCopy(...args),
    copyHistory: async id => {
      const history = await primary.getCopySource(id);
      const messages = await supplementalMessages?.list(id) || [];
      if (!history && !messages.length) return findSession(id, "all", {});
      return { ...history, title: history?.name, messages };
    },
    getPanelHistoryInfo: id => primary.getPanelHistoryInfo(id),
    getDirectoryHistoryInfo: id => primary.getDirectoryHistoryInfo?.(id),
    getSourceRevision: async (threadId) => {
      // Legacy providers can report extra messages but have no revision covering them.
      if (supplementalMessages && !supplementalMessages.revision && (await supplementalMessages.list(threadId)).length) return null;
      const images = supplementalMessages?.revision ? await supplementalMessages.revision(threadId) : '';
      const base = await primary.getSourceRevision(threadId);
      return withImageRevision(base, images);
    },
    sendMessage,
    steerMessage: (...args) => primary.steerMessage(...args),
    restoreFailedModel: (...args) => primary.restoreFailedModel?.(...args),
    assertQueuedModel: (id, settings) => primary.assertQueuedModel?.(id, settings),
    interrupt: (...args) => primary.interrupt(...args),
    forkSession: (...args) => primary.forkSession(...args),
    createFromProvider: (...args) => primary.createFromProvider(...args),
    revertSession: (...args) => primary.revertSession(...args),
    archiveSession: (...args) => primary.archiveSession(...args),
    unarchiveSession: (...args) => primary.unarchiveSession(...args),
    listModels: (...args) => primary.listModels(...args),
    updateModel: (...args) => primary.updateModel(...args),
    getModelSelection: (...args) => primary.getModelSelection?.(...args),
    assertSendAvailable: (...args) => primary.assertSendAvailable?.(...args),
    updateReasoningEffort: (...args) => primary.updateReasoningEffort(...args),
    getRuntimeContext: (...args) => primary.getRuntimeContext(...args),
    getThreadStatus: (...args) => primary.getThreadStatus(...args),
    compactContext: (...args) => primary.compactContext(...args),
    reviewSession: (...args) => primary.reviewSession(...args),
    getGoal: (...args) => primary.getGoal(...args),
    setGoal: (...args) => primary.setGoal(...args),
    clearGoal: (...args) => primary.clearGoal(...args),
    getPendingUserInput: (...args) => primary.getPendingUserInput(...args),
    respondToUserInput: (...args) => primary.respondToUserInput(...args),
    close: () => {
      inFlightFinds.clear();
      primary.close();
      fallback.close();
      void contentVersionStore?.close?.();
    },
  };
};
