import { recordUse } from "../../shared/api/recordUse";
import { onFeatureChange } from "../../shared/api/projectEvents";
import { useWorkspacePreference } from "../desktop/useWorkspacePreference";
import { formatTimestamp } from "../../shared/format/dateTime";
import { useDismissibleLayer } from "../../shared/hooks/useDismissibleLayer";
import { Activity, ChevronDown, MessageSquare, MessagesSquare, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchJson } from "../../shared/api/http";
import { readValidStorage, writeStorage } from "../../shared/state/storage";
import styles from "./ProjectStatusControl.module.css";
import { ModelCheckDialog } from "./ModelCheckDialog";

interface ProjectEvent {
  id: string;
  dayKey: string;
  title: string;
  summary: string;
  startMessageId: string;
  startAt: string;
  updatedAt: string;
  projectItem?: { id: string; title: string };
}

interface StatusConversation {
  id: string;
  kind: "conversation" | "group";
  label: string;
  latestAt: string;
  events: ProjectEvent[];
}

interface ProjectStatus {
  project: { id: string; name: string };
  dayKey: string;
  todayProgress: string[];
  progressDay: string | null;
  progressUpdatedAt: string | null;
  updateError?: string | null;
  conversations: StatusConversation[];
}

interface ProjectStatusControlProps {
  projectId?: string;
  projectRoot?: string;
  currentSourceId?: string;
}

const cachePrefix = "negus:project-status:v2:";
const expandedPrefix = "negus:project-status:expanded:";
const validStatus = (value: unknown): value is ProjectStatus => Boolean(
  value
  && typeof value === "object"
  && Array.isArray((value as ProjectStatus).todayProgress)
  && Array.isArray((value as ProjectStatus).conversations),
);
const readCache = (key: string) => readValidStorage(cachePrefix + key, validStatus);
const readExpanded = (key: string) => readValidStorage(expandedPrefix + key,
  (value): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string"));

const formatRange = (startAt: string, updatedAt: string) => {
  const start = formatTimestamp(startAt);
  const end = formatTimestamp(updatedAt);
  return start === end ? start : `${start} - ${end}`;
};

const addCalendarDays = (date: string, amount: number) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
};

const removeConversation = (status: ProjectStatus, sourceId: string): ProjectStatus => {
  const conversations = status.conversations.filter((conversation) => conversation.id !== sourceId);
  if (conversations.length === status.conversations.length) return status;
  const previousDay = addCalendarDays(status.dayKey, -1);
  const selected: ProjectEvent[] = [];
  let fallback: ProjectEvent | undefined;
  for (const conversation of conversations) for (const event of conversation.events) {
    if (event.dayKey === status.dayKey) selected.push(event);
    else if (event.dayKey === previousDay && (!fallback || event.updatedAt > fallback.updatedAt)) fallback = event;
  }
  if (!selected.length && fallback) selected.push(fallback);
  selected.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return {
    ...status,
    conversations,
    todayProgress: [...new Set(selected.map((event) => event.title).filter(Boolean))].slice(0, 6),
    progressDay: selected[0]?.dayKey || null,
    progressUpdatedAt: selected[0]?.updatedAt || null,
  };
};

export function ProjectStatusControl({
  projectId = "",
  projectRoot = "",
  currentSourceId = "",
}: ProjectStatusControlProps) {
  const identityKey = projectId || projectRoot;
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatus] = useState<ProjectStatus | null>(() => readCache(identityKey));
  const [expandedIds, setExpandedIds] = useWorkspacePreference("expanded", () => readExpanded(identityKey), expandedPrefix + identityKey, identityKey);
  const controlRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStatus(readCache(identityKey));
  }, [identityKey]);

  useEffect(() => {
    const onArchived = (event: Event) => {
      const threadId = (event as CustomEvent<{ threadId?: string }>).detail?.threadId;
      if (!threadId) return;
      setStatus((current) => {
        if (!current) return current;
        const next = removeConversation(current, `conversation:${threadId}`);
        if (next !== current) writeStorage(cachePrefix + identityKey, next);
        return next;
      });
    };
    window.addEventListener("negus:conversation-archived", onArchived);
    return () => window.removeEventListener("negus:conversation-archived", onArchived);
  }, [identityKey]);

  useEffect(() => {
    if (!open || !identityKey) return undefined;
    let busy = false;
    const controller = new AbortController();
    const query = new URLSearchParams(projectId ? { projectId } : { projectRoot });
    let lastResponse = "";
    const load = () => {
      if (controller.signal.aborted || busy || document.hidden) return;
      busy = true;
      void fetchJson<ProjectStatus>(`/api/project-status?${query}`, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
        .then((next) => {
          if (controller.signal.aborted || !validStatus(next)) return;
          setLoadError(false);
          const response = JSON.stringify(next);
          if (response === lastResponse) return;
          lastResponse = response;
          setStatus(next);
          writeStorage(cachePrefix + identityKey, next);
        })
        .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
        .finally(() => { busy = false; });
    };
    load();
    const timer = window.setInterval(load, 2500);
    const unsubscribe = onFeatureChange(feature => {
      if (/^(?:conversation_|message_|room_|employee_message|task_)/.test(feature)) load();
    });
    document.addEventListener("visibilitychange", load);
    return () => {
      unsubscribe();
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [identityKey, open, projectId, projectRoot]);

  useDismissibleLayer({
    active: open,
    onDismiss: () => setOpen(false),
    isInside: target => target instanceof Node && Boolean(controlRef.current?.contains(target)),
  });

  const conversations = useMemo(() => [...(status?.conversations || [])]
    .sort((left, right) => {
      if (left.id === currentSourceId) return -1;
      if (right.id === currentSourceId) return 1;
      return right.latestAt.localeCompare(left.latestAt);
    })
    .slice(0, 3), [currentSourceId, status?.conversations]);

  const isExpanded = (sourceId: string) => expandedIds === null
    ? sourceId === currentSourceId
    : expandedIds.includes(sourceId);

  const toggleExpanded = (sourceId: string) => {
    const current = expandedIds ?? (currentSourceId ? [currentSourceId] : []);
    setExpandedIds(current.includes(sourceId) ? current.filter(id => id !== sourceId) : [...current, sourceId]);
  };

  const locateMessage = (messageId: string) => {
    if (!messageId || typeof CSS === "undefined" || !CSS.escape) return;
    const target = document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
    if (!target) return;
    setOpen(false);
    window.requestAnimationFrame(() => target.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const usingPreviousDay = Boolean(status?.progressDay && status.progressDay !== status.dayKey);

  return (
    <div className={styles.control} ref={controlRef}>
      <button
        className={open ? styles.activeButton : ""}
        type="button"
        title="项目状态"
        aria-label="项目状态"
        aria-expanded={open}
        onClick={() => { if (!open) recordUse("project_status"); setOpen(!open); }}
      >
        <Activity aria-hidden="true" /><span>状态</span>
      </button>
      {open ? (
        <aside className={styles.panel} aria-label="项目状态">
          <header className={styles.header}>
            <div>
              <strong>{status?.project.name || "项目状态"}</strong>
              <span>每日 04:00 切换日期</span>
            </div>
            <button className={styles.closeButton} type="button" title="关闭" aria-label="关闭项目状态" onClick={() => setOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </header>
          <div className={styles.body}>
            <section className={styles.progress}>
              <h2>今日进度</h2>
              <ModelCheckDialog />
              {loadError || status?.updateError ? <p role="status" className={styles.empty}>{loadError ? "进度暂时读取失败，正在重试。" : status?.updateError}</p> : null}
              {status?.todayProgress.length ? (
                <ul>{status.todayProgress.map((item) => <li key={item}>{item}</li>)}</ul>
              ) : <p className={styles.empty}>暂无最新内容</p>}
              {status?.progressUpdatedAt ? (
                <time dateTime={status.progressUpdatedAt}>
                  {usingPreviousDay ? "沿用最近内容" : "最后更新"} · {formatTimestamp(status.progressUpdatedAt, true)}
                </time>
              ) : null}
            </section>
            <section className={styles.conversations}>
              <h2>最近会话</h2>
              {conversations.length ? conversations.map((conversation) => {
                const expanded = isExpanded(conversation.id);
                const SourceIcon = conversation.kind === "group" ? MessagesSquare : MessageSquare;
                return (
                  <section className={styles.conversation} key={conversation.id}>
                    <button
                      className={styles.conversationHeader}
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggleExpanded(conversation.id)}
                    >
                      <SourceIcon aria-hidden="true" />
                      <span>{conversation.label}</span>
                      <time dateTime={conversation.latestAt}>{formatTimestamp(conversation.latestAt)}</time>
                      <ChevronDown className={expanded ? styles.expandedChevron : ""} aria-hidden="true" />
                    </button>
                    {expanded ? (
                      <div className={styles.events}>
                        {conversation.events.slice().reverse().map((event) => {
                          const content = (
                            <>
                              <div className={styles.eventHeading}>
                                <strong>{event.title}</strong>
                                <time dateTime={event.updatedAt}>{formatRange(event.startAt, event.updatedAt)}</time>
                              </div>
                              <p>{event.summary}</p>
                              {event.projectItem ? <span className={styles.projectItem}>{event.projectItem.id} · {event.projectItem.title}</span> : null}
                            </>
                          );
                          return conversation.id === currentSourceId && event.startMessageId ? (
                            <button className={styles.event} type="button" key={event.id} title="定位到这条指令" onClick={() => locateMessage(event.startMessageId)}>
                              {content}
                            </button>
                          ) : <article className={styles.event} key={event.id}>{content}</article>;
                        })}
                      </div>
                    ) : null}
                  </section>
                );
              }) : <p className={styles.empty}>暂无最新内容</p>}
            </section>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
