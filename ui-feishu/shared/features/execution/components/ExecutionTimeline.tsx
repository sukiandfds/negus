import { useEffect, useState } from "react";
import { Brain, ChevronRight, CircleAlert, FilePenLine, LoaderCircle, Search, Terminal, Wrench } from "lucide-react";
import type { ExecutionActivity, ExecutionStatus } from "../model/types";
import type { ContextStatus } from "../../context-management/model/types";
import styles from "./ExecutionTimeline.module.css";
import { CodeBlock } from "../../../shared/components/CodeBlock";

const iconFor = (activity: ExecutionActivity) => {
  if (activity.phase === "command") return Terminal;
  if (activity.phase === "fileChange") return FilePenLine;
  if (activity.phase === "tool" && activity.label.includes("搜索")) return Search;
  if (activity.phase === "tool") return Wrench;
  return Brain;
};

const elapsedText = (durationMs: number) => {
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
};

export function ExecutionNotice({ text }: { text: string }) {
  return <div className={styles.failureDetail} role="status"><CircleAlert aria-hidden="true" /><span>{text}</span></div>;
}

export function ExecutionTimeline({
  status,
  contextStatus, compactSummary = false,
}: {
  status: ExecutionStatus;
  contextStatus: ContextStatus;
  compactSummary?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    setExpanded(false);
    setNow(Date.now());
  }, [status.startedAt]);

  useEffect(() => {
    if (!status.active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status.active]);

  const failed = status.phase === "failed" || status.phase === "systemError";
  const interrupted = status.phase === "interrupted";
  const terminalIssue = failed || interrupted;
  const notices = interrupted && status.interruptionReason === "serviceRestart" ? [] : [...new Set([...(status.notices || []), ...(terminalIssue && status.detail ? [status.detail] : [])])];
  const activities = status.activities || [];
  const startedAt = Date.parse(status.startedAt || "");
  const liveDurationMs = Number.isFinite(startedAt) ? now - startedAt : 0;
  const elapsed = status.active
    ? elapsedText(liveDurationMs)
    : Number.isFinite(status.durationMs) ? elapsedText(status.durationMs || 0) : "";
  const compacting = contextStatus.threadId === status.threadId && contextStatus.phase === "compacting";
  if (compacting && status.phase === "completed") return null;
  const label = compacting ? "正在压缩上下文" : status.phase === "submitted" ? "连接状态" : status.label.replace(/^Codex\s*/u, "");

  if (compactSummary) return <p role="status">{label}{elapsed ? " · "+elapsed : ""}</p>;

  return (
    <section className={styles.timeline} aria-label="Codex 工作过程">
      <button className={styles.header} type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        {status.active
          ? <LoaderCircle className={styles.spinner} aria-hidden="true" />
          : terminalIssue
            ? <CircleAlert className={failed ? styles.failed : styles.interrupted} aria-hidden="true" />
            : null}
        <span>{label}</span>
        {elapsed ? <time>{elapsed}</time> : null}
        <ChevronRight className={expanded ? styles.expanded : ""} aria-hidden="true" />
      </button>
      {(
        <div className={`${styles.activitiesWrap} ${expanded ? styles.open : ""}`} aria-hidden={!expanded}>
        <div className={styles.activities}>
          {activities.length ? activities.map((activity) => {
            const Icon = iconFor(activity);
            return (
              <div className={styles.activity} key={activity.id}>
                <span className={styles.activityIcon}><Icon aria-hidden="true" /></span>
                <div>
                  <span>{activity.label}</span>
                  {activity.detail
                    ? activity.phase === "working"
                      ? <span>{activity.detail}</span>
                      : activity.phase === "command"
                        ? <CodeBlock text={activity.detail} language="命令" compact />
                        : <code>{activity.detail}</code>
                    : null}
                </div>
              </div>
            );
          }) : null}
        </div>
        </div>
      )}
      {notices.map(notice => <ExecutionNotice key={notice} text={notice} />)}
    </section>
  );
}
