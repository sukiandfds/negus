import { mergeHistory, mergeMessageList } from "../../conversations/state/historyMerge.ts";
import type { GroupEvent, GroupMessage, GroupMessagePage, GroupSnapshot } from "../model/types";
import { groupApi } from "./groupApi";
import { createPendingAgentMessage, removePendingAgentMessages } from "./groupMessageState";

export function applyGroupEvent(current: GroupSnapshot, event: GroupEvent, reviewing = false): GroupSnapshot {
  const { messages, activeWorks = [] } = current;
  switch (event.type) {
    case "group_room_updated":
      return { ...current, room: event.room, agents: event.agents };
    case "group_members_changed":
      return { ...current, members: event.members };
    case "group_shared_updated":
      return { ...current, shared: event.shared, readProgress: event.readProgress };
    case "group_message_created":
      return {
        ...current,
        room: { ...current.room, messageCount: event.messageCount ?? current.room.messageCount },
        messages: reviewing ? messages : mergeMessageList(messages, event.message),
        activeWorks: activeWorks.filter(work => work.workId !== event.message.workId || event.message.phase === "commentary"),
      };
    case "group_message_updated":
      if (reviewing && !messages.some(message => message.id === event.message.id)) return current;
      return { ...current, messages: mergeMessageList(messages, event.message) };
    case "group_agent_updated":
      return {
        ...current,
        agents: current.agents.map(agent => agent.id === event.agent.id ? event.agent : agent),
        activeWorks: event.agent.active ? activeWorks : activeWorks.filter(work => work.agentId !== event.agent.id),
        messages: event.agent.active ? messages : removePendingAgentMessages(messages, event.agent.id),
      };
    case "group_agent_started":
      if (messages.some(row => row.workId === event.workId && !row.pending && row.phase !== "commentary")) return current;
      return {
        ...current,
        messages: reviewing ? messages : mergeMessageList(messages, createPendingAgentMessage(event)),
        activeWorks: [...activeWorks.filter(work => work.workId !== event.workId), {
          workId: event.workId, agentId: event.agentId, agentName: event.agentName, startedAt: event.startedAt, phase: "working",
        }],
      };
    default:
      return current;
  }
}

// Each read owns only events received during that request. Streaming deltas stay in the live buffer.
export function createGroupReads(roomId: string) {
  const pending = new Set<GroupEvent[]>();
  async function read<T>(fetch: () => Promise<T>, merge: (data: T, events: GroupEvent[]) => T) {
    const events: GroupEvent[] = [];
    pending.add(events);
    try { return merge(await fetch(), events); }
    finally { pending.delete(events); }
  }
  return {
    record(event: GroupEvent) {
      for (const events of pending) events.push(event);
    },
    snapshot: (signal?: AbortSignal) => read(() => groupApi.snapshot(roomId, signal),
      (snapshot, events) => events.reduce((next, event) => applyGroupEvent(next, event), snapshot)),
    page: (params: Parameters<typeof groupApi.messages>[1], signal: AbortSignal) =>
      read(() => groupApi.messages(roomId, params, signal), (page, events) => {
        if (!events.length || !page.found) return page;
        const ids = new Set(page.messages.map(row => row.id));
        const live = !page.date && !page.hasNewer;
        const changes = [];
        let hasNewer = page.hasNewer;
        for (const event of events) {
          if (event.type === "group_message_created" && (event.message.sequence || 0) > page.newestSequence) {
            if (live) ids.add(event.message.id);
            else hasNewer = true;
          }
          if ((event.type === "group_message_created" || event.type === "group_message_updated") && ids.has(event.message.id)) {
            changes.push(event.message);
          }
        }
        const messages = changes.length ? mergeMessageList(page.messages, changes) : page.messages;
        return { ...page, hasNewer, messages, newestSequence: messages.at(-1)?.sequence || page.newestSequence };
      }),
  };
}

export function mergeGroupPage(current: GroupSnapshot, page: GroupMessagePage, replace: boolean, pending: Map<string, GroupMessage>): GroupSnapshot {
  const messages = replace
    ? mergeHistory([...pending.values()], page.messages, page.hasOlder)
    : mergeMessageList(page.messages, current.messages);
  const { messages: _messages, ...history } = page;
  const previous = current.history;
  const oldestSequence = messages[0]?.sequence || history.oldestSequence;
  const newestSequence = messages.at(-1)?.sequence || history.newestSequence;
  return {
    ...current,
    messages,
    history: replace ? history : {
      ...history,
      oldestSequence,
      newestSequence,
      hasOlder: history.oldestSequence <= (previous?.oldestSequence || Number.MAX_SAFE_INTEGER)
        ? history.hasOlder
        : Boolean(previous?.hasOlder),
      hasNewer: history.newestSequence >= (previous?.newestSequence || 0)
        ? history.hasNewer
        : Boolean(previous?.hasNewer),
    },
  };
}
