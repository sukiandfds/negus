import { isOptimisticId, optimisticSubmissionId } from "../../../../../windows/server/conversations/message-identity.mjs";
import { mergeMessageList } from "../../conversations/state/historyMerge.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { beginOptimisticSend } from "../../conversations/state/optimisticMessage";
import type { MediaFile } from "../../../shared/model/media";
import { getOrCreateMember } from "../data/groupMemberStorage";
import { mergeGroupPage } from "../data/groupReads";
import { groupApi } from "../data/groupApi";
import { restoreGroupHistory, restoreGroupPreview, readGroupSnapshot, reconcileGroupSnapshot, writeGroupSnapshot } from "../data/groupSnapshot";
import { mentionedAgentIds } from "../../../../../windows/server/group-chat/mentions.mjs";
import type { GroupMessage, GroupSnapshot, StoredMember } from "../model/types";
import { useGroupEvents } from "../realtime/useGroupEvents";

import { describeSendResult } from "../model/sendReceipt";

export function useGroupRoom(initialRoomId = "current-project") {
  const [initialSnapshot] = useState(() => readGroupSnapshot(initialRoomId));
  const [snapshot, setSnapshot] = useState<GroupSnapshot | null>(initialSnapshot);
  const [roomId, setRoomId] = useState(initialSnapshot?.room.id || initialRoomId);
  const [member] = useState<StoredMember>(getOrCreateMember);
  const [loading, setLoading] = useState(!initialSnapshot);
  const [initialSyncReady, setInitialSyncReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyNotice, setHistoryNotice] = useState("");
  const [historyNavigation, setHistoryNavigation] = useState({ version: 0, align: "bottom" as "top" | "bottom" });
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryingMessageId, setRetryingMessageId] = useState("");
  const sendingRef = useRef(false);
  const activeRoomIdRef = useRef(roomId);
  const sendGenerationRef = useRef(0);
  const roomGenerationRef = useRef(0);
  const refreshVersionRef = useRef(0);
  const historyRequestRef = useRef<AbortController | null>(null);
  const pendingMessagesRef = useRef(new Map<string, GroupMessage>());
  const snapshotRef = useRef(snapshot);
  const queuedAgentIdsRef = useRef<string[]>([]);
  const knownWorkIdsRef = useRef(new Set<string>());
  snapshotRef.current = snapshot;
  const historyLoadingRef = useRef(false);
  activeRoomIdRef.current = roomId;
  const reviewingHistory = Boolean(snapshot?.history?.date || snapshot?.history?.hasNewer);
  const realtime = useGroupEvents(setSnapshot, roomId, reviewingHistory);
  const { reads } = realtime;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const generation = roomGenerationRef.current;
    const version = ++refreshVersionRef.current;
    const isCurrent = () => !signal?.aborted && generation === roomGenerationRef.current
      && roomId === activeRoomIdRef.current && version === refreshVersionRef.current;
    try {
      const next = await reads.snapshot(signal);
      if (!isCurrent()) return;
      setSnapshot((current) => isCurrent() ? reconcileGroupSnapshot(
        next,
        current,
        [...pendingMessagesRef.current.values()],
      ) : current);
      setError("");
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [roomId, reads]);

  const loadHistory = useCallback(async (params: Record<string, string | number | undefined>, replace = false) => {
    if (historyLoadingRef.current) return false;
    const generation = roomGenerationRef.current;
    const controller = new AbortController();
    historyRequestRef.current = controller;
    const isCurrent = () => !controller.signal.aborted && generation === roomGenerationRef.current
      && roomId === activeRoomIdRef.current;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    setError("");
    try {
      const page = await reads.page(params, controller.signal);
      if (!isCurrent()) return false;
      if (!page.found) {
        setHistoryNotice(params.around ? "没有找到被引用的原消息" : "当天无消息");
        return false;
      }
      setSnapshot(current => current && generation === roomGenerationRef.current
        ? mergeGroupPage(current, page, replace, pendingMessagesRef.current) : current);
      setHistoryNotice("");
      return page.messages.length > 0;
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      if (historyRequestRef.current === controller) {
        historyRequestRef.current = null;
        historyLoadingRef.current = false;
        setHistoryLoading(false);
      }
    }
  }, [roomId, reads]);

  const loadOlder = useCallback(() => loadHistory({ before: snapshot?.history?.oldestSequence || snapshot?.messages[0]?.sequence }, false), [loadHistory, snapshot?.history?.oldestSequence, snapshot?.messages]);
  const loadNewer = useCallback(() => loadHistory({ after: snapshot?.history?.newestSequence || snapshot?.messages.at(-1)?.sequence }, false), [loadHistory, snapshot?.history?.newestSequence, snapshot?.messages]);
  const jumpToDate = useCallback(async (date: string) => {
    const generation = roomGenerationRef.current;
    const moved = await loadHistory({ date }, true);
    if (moved && generation === roomGenerationRef.current) setHistoryNavigation((current) => ({ version: current.version + 1, align: "top" }));
    return moved;
  }, [loadHistory]);
  const revealMessage = useCallback(async (reply: { id: string; sequence?: number } | null | undefined) => {
    const id = String(reply?.id || "");
    if (!id) return false;
    const visible = snapshotRef.current?.messages.some((message) => message.id === id);
    if (!visible) {
      const sequence = Number(reply?.sequence);
      if (!Number.isSafeInteger(sequence) || sequence <= 0) {
        setHistoryNotice("原消息不在当前已加载的记录里");
        return false;
      }
      const moved = await loadHistory({ around: sequence }, true);
      if (!moved) return false;
    }
    setFocusRequest((current) => ({ id, nonce: (current?.nonce || 0) + 1 }));
    setHistoryNotice("");
    return true;
  }, [loadHistory]);
  const returnToLatest = useCallback(async () => {
    const generation = roomGenerationRef.current;
    const moved = await loadHistory({}, true);
    if (moved && generation === roomGenerationRef.current) setHistoryNavigation((current) => ({ version: current.version + 1, align: "bottom" }));
    return moved;
  }, [loadHistory]);

  const ensureLiveTail = useCallback(async () => {
    const history = snapshotRef.current?.history;
    if (!history?.date && !history?.hasNewer) return true;
    const generation = roomGenerationRef.current;
    const moved = await loadHistory({}, true);
    if (!moved || generation !== roomGenerationRef.current || activeRoomIdRef.current !== roomId) return false;
    setHistoryNavigation((current) => ({ version: current.version + 1, align: "bottom" }));
    return true;
  }, [loadHistory, roomId]);

  useEffect(() => {
    const controller = new AbortController();
    const generation = roomGenerationRef.current;
    let restoredHistory = false;
    const restore = (saved: GroupSnapshot | undefined, full: boolean) => {
      if (saved?.room.id !== roomId || controller.signal.aborted || generation !== roomGenerationRef.current
        || (!full && restoredHistory)) return;
      if (full) restoredHistory = true;
      setSnapshot(current => current ? reconcileGroupSnapshot(current, saved, [...pendingMessagesRef.current.values()])
        : reconcileGroupSnapshot(saved, null, [...pendingMessagesRef.current.values()]));
      setLoading(false);
    };
    void restoreGroupPreview(roomId).then(saved => restore(saved, false));
    void restoreGroupHistory(roomId).then(saved => restore(saved, true));
    void refresh(controller.signal).finally(() => {
      if (!controller.signal.aborted && generation === roomGenerationRef.current) setInitialSyncReady(true);
    });
    return () => controller.abort();
  }, [refresh, roomId]);

  useEffect(() => () => {
    roomGenerationRef.current += 1;
    historyRequestRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!snapshot || !initialSyncReady) return;
    const timer = window.setTimeout(() => void writeGroupSnapshot(snapshot), 250);
    return () => window.clearTimeout(timer);
  }, [snapshot, initialSyncReady]);

  const selectRoom = useCallback((nextRoomId: string) => {
    const next = String(nextRoomId || "").trim();
    if (!next || next === activeRoomIdRef.current) return;
    if (snapshot && initialSyncReady) void writeGroupSnapshot(snapshot);
    const cached = readGroupSnapshot(next);
    roomGenerationRef.current += 1;
    activeRoomIdRef.current = next;
    historyRequestRef.current?.abort();
    historyRequestRef.current = null;
    historyLoadingRef.current = false;
    setHistoryLoading(false);
    sendGenerationRef.current += 1;
    sendingRef.current = false;
    pendingMessagesRef.current.clear();
    setRoomId(next);
    setSnapshot(cached);
    setLoading(!cached);
    setSending(false);
    setRetryingMessageId("");
    setInitialSyncReady(false);
    setError("");
    queuedAgentIdsRef.current = [];
    setNotice("");
    setFocusRequest(null);
    setHistoryNotice("");
    setHistoryNavigation((current) => ({ version: current.version + 1, align: "bottom" }));
  }, [snapshot, initialSyncReady]);

  useEffect(() => {
    if (!member) return;
    const controller = new AbortController();
    const ping = () => groupApi.presence(member, roomId, controller.signal).catch(() => {});
    void ping();
    const timer = window.setInterval(ping, 20000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [member, roomId]);

  const resolveReply = (replyTo: GroupMessage["replyTo"]) => {
    if (!replyTo?.id) return null;
    const clientMessageId = optimisticSubmissionId(replyTo.id);
    if (!clientMessageId) return replyTo;
    const confirmed = snapshotRef.current?.messages.find((message) => message.clientMessageId === clientMessageId
      && !message.pending
      && !isOptimisticId(message.id));
    if (!confirmed) return undefined;
    return {
      id: confirmed.id,
      authorName: confirmed.authorName,
      text: (confirmed.text || replyTo.text || "").trim().slice(0, 160),
      sequence: confirmed.sequence,
    };
  };

  const publishMessage = useCallback((message: GroupMessage) => {
    if (message.pending || message.failure) pendingMessagesRef.current.set(message.clientMessageId!, message);
    else pendingMessagesRef.current.delete(message.clientMessageId!);
    setSnapshot(current => current && { ...current, messages: mergeMessageList(current.messages, message) });
    return message;
  }, []);

  const deliver = useCallback(async (row: GroupMessage, sender: StoredMember, requestRoomId: string, sendGeneration: number) => {
    const clientMessageId = row.clientMessageId!;
    try {
      const result = await groupApi.send(sender, requestRoomId, row.text, clientMessageId, (row.attachments || []).map(file => file.id), row.replyTo);
      if (sendGeneration !== sendGenerationRef.current || activeRoomIdRef.current !== requestRoomId) return false;
      publishMessage({ ...result.message, clientMessageId: result.message.clientMessageId || clientMessageId });
      const followUp = describeSendResult(result);
      queuedAgentIdsRef.current = followUp.agentIds;
      if (followUp.agentIds.length) {
        knownWorkIdsRef.current = new Set((snapshotRef.current?.activeWorks || []).map((work) => work.workId));
      }
      setNotice(followUp.notice);
      return true;
    } catch (reason) {
      if (sendGeneration !== sendGenerationRef.current || activeRoomIdRef.current !== requestRoomId) return false;
      publishMessage({ ...row, pending: false, failure: true, deliveryError: reason instanceof Error ? reason.message : String(reason) });
      return false;
    } finally {
      if (sendGeneration === sendGenerationRef.current) {
        sendingRef.current = false;
        setSending(false);
        setRetryingMessageId("");
      }
    }
  }, [publishMessage]);

  const send = useCallback(async (text: string, attachments: MediaFile[] = [], replyTo: GroupMessage["replyTo"] = null, finishUpload?: (id: string) => Promise<MediaFile[]>) => {
    if (!member || sendingRef.current || (!text.trim() && !attachments.length)) return false;
    const resolvedReply = resolveReply(replyTo);
    if (replyTo?.id && resolvedReply === undefined) {
      setError("引用的消息还在发送，请稍后再发");
      return false;
    }
    sendingRef.current = true;
    setSending(true);
    setError("");
    const requestRoomId = roomId;
    const sendGeneration = ++sendGenerationRef.current;
    let optimisticMessage = beginOptimisticSend(text.trim(), attachments, row => publishMessage({
      id: row.id, clientMessageId: row.submissionId, createdAt: row.createdAt, text: row.text,
      pending: true, type: "human", authorId: member.id, authorName: member.name, agentId: null,
      targetAgentIds: mentionedAgentIds(text, snapshotRef.current?.agents || []), replyTo: resolvedReply, attachments, artifactIds: [],
    }));
    const clientMessageId = optimisticMessage.clientMessageId!;
    try {
      if (!(await ensureLiveTail())) throw new Error("最新消息加载失败");
      if (sendGeneration !== sendGenerationRef.current || activeRoomIdRef.current !== requestRoomId) return false;
      if (finishUpload) {
        attachments = await finishUpload(clientMessageId);
        if (sendGeneration !== sendGenerationRef.current || activeRoomIdRef.current !== requestRoomId) return false;
        optimisticMessage = publishMessage({ ...optimisticMessage, attachments });
      }
    } catch (reason) {
      if (sendGeneration === sendGenerationRef.current && activeRoomIdRef.current === requestRoomId) {
        pendingMessagesRef.current.delete(clientMessageId);
        setSnapshot(current => current && { ...current, messages: current.messages.filter(m => m.id !== optimisticMessage.id) });
        setError(reason instanceof Error ? reason.message : String(reason));
        sendingRef.current = false;
        setSending(false);
      }
      return false;
    }
    void deliver(optimisticMessage, member, requestRoomId, sendGeneration);
    return true;
  }, [deliver, ensureLiveTail, member, roomId, publishMessage]);

  useEffect(() => {
    const waiting = queuedAgentIdsRef.current;
    if (!waiting.length || !snapshot) return;
    const started = (snapshot.activeWorks || []).some((work) => waiting.includes(work.agentId) && !knownWorkIdsRef.current.has(work.workId));
    if (!started) return;
    queuedAgentIdsRef.current = [];
    setNotice("");
  }, [snapshot]);

  const interrupt = useCallback(async () => {
    setError("");
    try {
      const result = await groupApi.interrupt(roomId);
      queuedAgentIdsRef.current = [];
      setNotice("");
      if (result.unresolvedCount) { setError(`已请求停止其他任务，${result.unresolvedCount} 条续派正在核对是否已发送`); return false; }
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  }, [roomId]);

  const setHold = useCallback(async (active: boolean, reason: string) => {
    if (!member) return false;
    setError("");
    try {
      const result = await groupApi.setHold(member, roomId, active, reason);
      setSnapshot(current => current && current.room.id === roomId
        ? { ...current, shared: result.shared, readProgress: result.readProgress }
        : current);
      setNotice(active ? "已暂停当前目标的后续写入" : "已恢复当前目标写入");
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  }, [member, roomId]);

  const retry = useCallback(async (message: GroupMessage) => {
    const clientMessageId = String(message.clientMessageId || "").trim();
    if (!member || message.type !== "human" || message.authorId !== member.id
      || message.failure !== true || !clientMessageId || sendingRef.current) return false;
    if (!(await ensureLiveTail()) || sendingRef.current || activeRoomIdRef.current !== roomId) return false;
    sendingRef.current = true;
    setSending(true);
    setRetryingMessageId(message.id);
    setError("");
    const requestRoomId = roomId;
    const sendGeneration = ++sendGenerationRef.current;
    return deliver(message, member, requestRoomId, sendGeneration);
  }, [deliver, ensureLiveTail, member, roomId]);

  const edit = useCallback(async (message: GroupMessage, text: string) => {
    const content = text.trim();
    if (!member || message.type !== "human"
      || message.pending || message.failure || !content || sendingRef.current) return false;
    sendingRef.current = true;
    setSending(true);
    setError("");
    const generation = ++sendGenerationRef.current;
    try {
      const result = await groupApi.edit(member, roomId, message.id, message.clientMessageId || "", content, message.text);
      if (generation !== sendGenerationRef.current) return false;
      publishMessage(result.message);
      setNotice("消息已更新");
      return true;
    } catch (reason) {
      if (generation === sendGenerationRef.current) setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      if (generation === sendGenerationRef.current) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  }, [member, roomId, publishMessage]);

  const forward = useCallback(async (sourceRoomId: string, targetRoomId: string, messageIds: string[], requestId: string) => {
    if (!member || sourceRoomId !== roomId || !targetRoomId || targetRoomId === sourceRoomId || !messageIds.length) return false;
    setError("");
    try {
      await groupApi.forward(member, sourceRoomId, targetRoomId, messageIds, requestId);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  }, [member, roomId]);

  return {
    snapshot, roomId, selectRoom, member, loading, initialSyncReady, sending, error, notice, send, retry, retryingMessageId, edit, forward, interrupt, setHold, refresh,
    historyLoading, historyNotice, historyNavigation, focusRequest, loadOlder, loadNewer, jumpToDate, returnToLatest, revealMessage,
    connected: realtime.connected,
    streaming: realtime.streaming,
    unseenLiveCount: realtime.unseenLiveCount,
  };
}
