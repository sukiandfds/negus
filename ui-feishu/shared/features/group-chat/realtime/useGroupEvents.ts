import { observeProjectStream } from "../../../shared/api/projectEvents";
import { mergeMessageList } from "../../conversations/state/historyMerge.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { applyGroupEvent, createGroupReads } from "../data/groupReads";
import { createPendingAgentMessage } from "../data/groupMessageState";
import { unfinishedGroupWorks, reconcileGroupSnapshot } from "../data/groupSnapshot";
import type { GroupEvent, GroupSnapshot, GroupStreamingMessage } from "../model/types";

export function useGroupEvents(setSnapshot: Dispatch<SetStateAction<GroupSnapshot | null>>, roomId: string, reviewingHistory: boolean) {
  const reads = useMemo(() => createGroupReads(roomId), [roomId]);
  const [connected, setConnected] = useState(false);
  const [unseenLiveCount, setUnseenLiveCount] = useState(0);
  const [streaming, setStreaming] = useState<Record<string, GroupStreamingMessage>>({});
  const sourceRef = useRef<ReturnType<typeof observeProjectStream> | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const streamingBuffer = useRef<Record<string, GroupStreamingMessage>>({});
  const streamingFrame = useRef(0);
  const reviewingHistoryRef = useRef(false);
  reviewingHistoryRef.current = reviewingHistory;

  useEffect(() => {
    if (!reviewingHistory) setUnseenLiveCount(0);
  }, [reviewingHistory]);

  useEffect(() => {
    let disposed = false;
    let openedOnce = false;
    setConnected(false);
    streamingBuffer.current = {};
    setStreaming({});
    setUnseenLiveCount(0);

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current === null) return;
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    };

    const reconcileSnapshot = async () => {
      try {
        const next = await reads.snapshot();
        if (disposed) return;
        const activeWorkIds = new Set(unfinishedGroupWorks(next.activeWorks, next.messages).map(work => work.workId));
        const nextBuffer = Object.fromEntries(Object.entries(streamingBuffer.current)
          .filter(([workId]) => activeWorkIds.has(workId)));
        streamingBuffer.current = nextBuffer;
        setStreaming(nextBuffer);
        setSnapshot((current) => reconcileGroupSnapshot(next, current));
      } catch {
        // The existing event stream remains usable if the reconnect snapshot fails.
      }
    };

    const connect = () => {
      if (disposed) return;
      sourceRef.current?.close();
      const events = observeProjectStream();
      sourceRef.current = events;
      events.onopen = () => {
        if (disposed || sourceRef.current !== events) return;
        const isReconnect = openedOnce;
        openedOnce = true;
        clearReconnectTimer();
        setConnected(true);
        if (isReconnect) void reconcileSnapshot();
      };
      events.onerror = () => {
        if (disposed || sourceRef.current !== events) return;
        setConnected(false);
        if (reconnectTimerRef.current !== null) return;
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          connect();
        }, 4000);
      };
      events.onmessage = (message) => {
      if (disposed || sourceRef.current !== events) return;
      try {
        const event = JSON.parse(message.data) as GroupEvent;
        const eventRoomId = "roomId" in event ? event.roomId : "";
        if (event.type.startsWith("group_") && eventRoomId && eventRoomId !== roomId) return;
        if (!event.type.startsWith("group_")) return;
        if (event.type !== "group_agent_delta") {
          reads.record(event);
          const reviewing = reviewingHistoryRef.current;
          setSnapshot(current => current && applyGroupEvent(current, event, reviewing));
        }
        if (event.type === "group_message_created") {
          if (reviewingHistoryRef.current) setUnseenLiveCount(count => count + 1);
          const nextBuffer = { ...streamingBuffer.current };
          if (event.message.workId) {
            delete nextBuffer[event.message.workId];
          } else if (event.message.agentId) {
            Object.keys(nextBuffer).forEach((workId) => {
              if (nextBuffer[workId].agentId === event.message.agentId) delete nextBuffer[workId];
            });
          }
          streamingBuffer.current = nextBuffer;
          setStreaming(nextBuffer);
        } else if (event.type === "group_agent_updated") {
          if (!event.agent.active) {
            const nextBuffer = Object.fromEntries(Object.entries(streamingBuffer.current)
              .filter(([, value]) => value.agentId !== event.agent.id));
            streamingBuffer.current = nextBuffer;
            setStreaming(nextBuffer);
          }
        } else if (event.type === "group_agent_started") {
          const value: GroupStreamingMessage = {
            workId: event.workId,
            agentId: event.agentId,
            agentName: event.agentName,
            itemId: "",
            text: "",
            startedAt: event.startedAt,
          };
          streamingBuffer.current = { ...streamingBuffer.current, [event.workId]: value };
          setStreaming(streamingBuffer.current);
        } else if (event.type === "group_agent_delta") {
          const workId = event.workId || `${event.agentId}:${event.itemId}`;
          const previous = streamingBuffer.current[workId];
          const value: GroupStreamingMessage = {
            workId,
            agentId: event.agentId,
            agentName: previous?.agentName,
            itemId: event.itemId,
            text: previous?.itemId === event.itemId ? previous.text + event.delta : event.delta,
            startedAt: previous?.startedAt || new Date().toISOString(),
          };
          streamingBuffer.current = {
            ...streamingBuffer.current,
            [workId]: value,
          };
          setSnapshot((current) => {
            if (!current || reviewingHistoryRef.current || current.messages.some((message) => message.workId === workId && message.phase !== "commentary")) return current;
            return {
              ...current,
              messages: mergeMessageList(current.messages, createPendingAgentMessage({
                workId,
                agentId: event.agentId,
                agentName: current.agents.find((agent) => agent.id === event.agentId)?.name,
                startedAt: value.startedAt,
              })),
            };
          });
          if (!streamingFrame.current) {
            streamingFrame.current = window.requestAnimationFrame(() => {
              streamingFrame.current = 0;
              setStreaming(streamingBuffer.current);
            });
          }
        }
      } catch {
        // Ignore malformed realtime events and wait for the next snapshot/event.
      }
      };
    };

    const reconnectWhenAvailable = () => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      clearReconnectTimer();
      setConnected(false);
      connect();
    };

    connect();
    window.addEventListener("online", reconnectWhenAvailable);
    document.addEventListener("visibilitychange", reconnectWhenAvailable);
    return () => {
      disposed = true;
      clearReconnectTimer();
      window.removeEventListener("online", reconnectWhenAvailable);
      document.removeEventListener("visibilitychange", reconnectWhenAvailable);
      sourceRef.current?.close();
      sourceRef.current = null;
      if (streamingFrame.current) window.cancelAnimationFrame(streamingFrame.current);
      streamingFrame.current = 0;
    };
  }, [roomId, setSnapshot, reads]);

  return { connected, streaming, unseenLiveCount, reads };
}
