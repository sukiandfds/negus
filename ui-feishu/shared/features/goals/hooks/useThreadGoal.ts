import { useCallback, useEffect, useRef, useState } from "react";
import { currentConversationId } from "../../../shared/api/conversationScope";
import { goalApi } from "../data/goalApi";
import type { ProjectEvent } from "../../execution/model/types";
import { goalCompletionKey, type EditableGoalStatus, type ThreadGoal } from "../model/types";

interface Snapshot {
  goal: ThreadGoal | null;
  error: string;
  cleanupKey?: string;
  retriedCompletion?: string;
  busy: boolean;
  revision: number;
  mutation: number;
  conversationId: string;
}
const empty = (): Snapshot => ({ goal: null, error: "", busy: false, revision: 0, mutation: 0, conversationId: "" });

import type { ConversationStore } from "../../conversations/state/conversationStore";

export function useThreadGoal(threadId: string, store: ConversationStore) {
  const entries = useRef(new Map<string, Snapshot>());
  const [, render] = useState(0);
  const entry = useCallback((id: string) => {
    if (!entries.current.has(id)) entries.current.set(id, { ...empty(),
      get goal() { return store.get(id).goal; },
      set goal(goal: ThreadGoal | null) { store.update(id, { goal }); } });
    return entries.current.get(id)!;
  }, [store]);
  const notify = useCallback((_id: string) => {
    render((n) => n + 1);
  }, []);
  const accept = useCallback((id: string, goal: ThreadGoal | null, remote = false) => {
    const value = entry(id);
    if (goal?.status === "complete" && store.dismissedGoals.get(id) === goalCompletionKey(goal)) return;
    if (goal && !goal.displayObjective && value.goal?.objective === goal.objective && value.goal.displayObjective) {
      goal = { ...goal, displayObjective: value.goal.displayObjective };
    }
    store.update(id, { goal }, remote);
    value.error = "";
    notify(id);
  }, [store, entry, notify]);

  const refresh = useCallback(async (_signal?: AbortSignal) => {
    if (!threadId) return null;
    await store.request(threadId);
    return store.get(threadId).goal;
  }, [store, threadId]);

  const update = useCallback(async (
    patch: { objective?: string; status?: EditableGoalStatus; tokenBudget?: number; attachmentIds?: string[]; submissionId?: string },
    targetId = threadId,
  ) => {
    if (!targetId) return null;
    const value = entry(targetId);
    value.conversationId = currentConversationId(targetId) || value.conversationId;
    if (value.busy) return null;
    const mutation = ++value.mutation;
    const revision = ++value.revision;
    value.busy = true;
    value.error = "";
    notify(targetId);
    try {
      const result = await goalApi.set(targetId, patch, undefined, value.conversationId);
      // A newer native notification or snapshot wins over an older HTTP response.
      if (value.revision === revision) accept(targetId, result.goal);
      return result.goal;
    } catch (reason) {
      if (patch.submissionId) throw reason;
      if (value.mutation === mutation) {
        value.error = reason instanceof Error ? reason.message : String(reason);
        notify(targetId);
      }
      return null;
    } finally {
      if (value.mutation === mutation) { value.busy = false; notify(targetId); }
    }
  }, [threadId, entry, accept, notify]);

  const clear = useCallback(async (preserveCompletion = false, targetId = threadId) => {
    if (!targetId) return false;
    const value = entry(targetId);
    if (value.busy) return false;
    const completed = value.goal?.status === "complete" ? value.goal : undefined;
    const mutation = ++value.mutation;
    const revision = ++value.revision;
    value.busy = true;
    value.error = "";
    notify(targetId);
    try {
      await goalApi.clear(targetId, undefined, currentConversationId(targetId) || value.conversationId, completed, preserveCompletion);
      if (completed && !preserveCompletion) store.dismissedGoals.set(targetId, goalCompletionKey(completed));
      const sameGoal = !completed || (value.goal?.status === "complete" && goalCompletionKey(value.goal) === goalCompletionKey(completed));
      // The user closed this completion. A cleared event during the request does not bring it back.
      const dismissed = completed && !preserveCompletion;
      if ((value.revision === revision || dismissed) && sameGoal) {
        value.goal = preserveCompletion && completed ? { ...completed, cleared: true } : null;
      }
      if (completed) {
        const key = goalCompletionKey(completed);
        void store.request(targetId).then(synced => {
          if (!synced || !preserveCompletion || value.mutation !== mutation || value.retriedCompletion === key) return;
          if (value.goal?.status !== "complete" || value.goal.cleared || goalCompletionKey(value.goal) !== key) return;
          value.retriedCompletion = key;
          value.cleanupKey = undefined;
          notify(targetId);
        });
      }
      return true;
    } catch (reason) {
      // A different tab may have replaced or dismissed this completion.
      if (completed) void store.request(targetId);
      if (value.mutation === mutation) {
        value.error = reason instanceof Error ? reason.message : String(reason);
        notify(targetId);
      }
      return false;
    } finally {
      if (value.mutation === mutation) { value.busy = false; notify(targetId); }
    }
  }, [threadId, entry, notify, store]);

  const handleEvent = useCallback((event: ProjectEvent) => {
    if (event.type !== "goal_status") return;
    const value = entry(event.threadId);
    if (event.conversationId) value.conversationId = event.conversationId;
    value.revision += 1;
    if (!event.goal && value.goal?.status === "complete") {
      void store.request(event.threadId);
      return;
    }
    accept(event.threadId, event.goal, true);
  }, [entry, accept, store]);

  const value = entry(threadId);
  useEffect(() => {
    if (value.goal?.objective.startsWith("Read the Codex goal objective file at ") && !value.goal.displayObjective) void refresh();
  }, [value.goal?.objective, value.goal?.updatedAt, value.busy, refresh]);
  useEffect(() => {
    // Native completion applies to every observed conversation, including background tabs.
    for (const [id, snapshot] of entries.current) {
      const goal = snapshot.goal;
      if (!store.synced.has(id) || goal?.status !== "complete" || snapshot.busy) continue;
      if (goal.cleared) continue;
      const key = goalCompletionKey(goal);
      if (snapshot.cleanupKey === key) continue;
      snapshot.cleanupKey = key;
      void clear(true, id);
    }
  });

  const reportPauseWarning = (warning: string) => {
    value.error = warning;
    notify(threadId);
  };
  return { goal: value.goal, busy: value.busy, error: value.error,
    refresh, update, clear, handleEvent, reportPauseWarning };
}
