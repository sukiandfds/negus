import fs from "node:fs/promises";
import path from "node:path";
import { resumeConversationThread } from "../execution/protocol.mjs";
import { conversationPrompt } from "./conversation-prompt.mjs";

export const threadNotLoaded = (error) => /thread not loaded/i.test(String(error?.message || ""));
export async function unloadIdleThread(client, threadId) {
  const existing = await client.request("thread/read", { threadId, includeTurns: false }).catch(error => {
    if (!threadNotLoaded(error)) throw error;
  });
  if (!existing || existing.thread?.status?.type === "notLoaded") return true;
  if (existing.thread?.status?.type !== "idle") return false;
  await client.request("thread/unsubscribe", { threadId });
  return true;
}
export const missingPersistedThread = (error) => /thread not loaded|no rollout found|session not found|rollout path missing/i.test(String(error?.message || ""));

export const isSameProjectRoot = (left, right) => {
  if (!left || !right) return false;
  try { return path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase(); } catch { return false; }
};

export function createNativeResume({
  client, ordinaryRole, threadCache, freshThreadRuntime, isAllowedProjectRoot,
  ensureProjectThread, summaryFromThread, historyFallback,
}) {
  const readSettingsThread = async (threadId, options = {}) => {
    try { return (await ensureProjectThread(threadId)).thread; }
    catch (error) {
      if (!threadNotLoaded(error)) throw error;
      const thread = await historyFallback?.(threadId, "all", { ...options, metadataOnly: true });
      if (!thread) throw error;
      return thread;
    }
  };

  const persistedThreadError = () => Object.assign(new Error("原会话记录尚未持久化，暂时无法切换配置"), { statusCode: 409 });

  const loadThreadForResume = async (threadId) => {
    let known;
    try {
      ({ thread: known } = await ensureProjectThread(threadId));
    } catch (error) {
      if (!threadNotLoaded(error)) throw error;
    }
    if (known?.path && known?.cwd) return known;
    const readThread = async () => {
      const { thread } = await client.request("thread/read", { threadId, includeTurns: false }).catch(error => {
        if (!threadNotLoaded(error)) throw error;
        return client.request("thread/read", { threadId, includeTurns: true });
      });
      if (thread?.id) threadCache.set(thread.id, thread);
      return thread;
    };
    try {
      const thread = await readThread();
      if (thread?.path) return thread;
    } catch (error) {
      if (!threadNotLoaded(error)) throw error;
    }
    const result = await resumeConversationThread(client, { threadId, excludeTurns: true }).catch(error => {
      if (missingPersistedThread(error)) throw persistedThreadError();
      throw error;
    });
    const resumed = result?.thread;
    if (resumed?.id) threadCache.set(resumed.id, resumed);
    return resumed?.path ? resumed : readThread();
  };

  const getSessionResumeInfo = async (threadId, { readOnly = false, ...options } = {}) => {
    let thread;
    try {
      thread = readOnly ? await readSettingsThread(threadId, options) : await loadThreadForResume(threadId);
    } catch (error) {
      if (error?.statusCode) throw error;
      if (missingPersistedThread(error)) throw persistedThreadError();
      throw error;
    }
    if (!readOnly) {
      if (!thread?.path || !isAllowedProjectRoot(thread.cwd)) throw persistedThreadError();
      await fs.access(thread.path).catch(() => { throw persistedThreadError(); });
    }
    return {
      path: thread.path, cwd: thread.cwd, model: thread.model, reasoningEffort: thread.reasoningEffort,
      manualTitle: thread.name?.trim() || "", summary: summaryFromThread(thread),
    };
  };

  const releaseSession = async (threadId) => {
    try {
      await ensureProjectThread(threadId);
      const result = await client.request("thread/read", { threadId, includeTurns: false });
      if (result.thread?.status?.type === "active") throw Object.assign(new Error("当前会话正在运行，请完成后再切换配置"), { statusCode: 409 });
      await client.request("thread/unsubscribe", { threadId });
    } catch (error) {
      if (error?.statusCode === 409) throw error;
      if (!threadNotLoaded(error)) throw error;
    }
    freshThreadRuntime.delete(threadId);
    threadCache.delete(threadId);
  };

  const resumeProviderSession = async (threadId, options) => {
    if (!isAllowedProjectRoot(options.cwd) || !path.isAbsolute(options.path)) throw new Error('无法验证原会话记录的位置');
    const params = {
      threadId, path: options.path, cwd: options.cwd, model: options.model,
      developerInstructions: conversationPrompt(ordinaryRole),
      ...(options.modelProvider ? { modelProvider: options.modelProvider } : {}),
      ...(options.reasoningEffort ? { config: { model_reasoning_effort: options.reasoningEffort } } : {}),
      excludeTurns: true,
    };
    const result = await client.request('thread/resume', params).catch(error => {
      if (options.strictPath || !/with stale path:.*(?:omit path and resume by thread id|active `[^`]+`)/su.test(String(error.message))) throw error;
      const { path: stalePath, ...byId } = params;
      return client.request('thread/resume', byId);
    });
    if (result.thread?.id !== threadId || !isSameProjectRoot(result.thread.cwd, options.cwd)) throw new Error('原会话恢复未通过校验，未发送消息');
    threadCache.set(threadId, result.thread);
    // This is a restored thread, not an empty freshly-created one.
    freshThreadRuntime.delete(threadId);
    return result;
  };

  return { loadThreadForResume, readSettingsThread, getSessionResumeInfo, releaseSession, resumeProviderSession };
}
