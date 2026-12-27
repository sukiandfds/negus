import type { ContextStatus } from "../../context-management/model/types";
import { executionNotices } from "../model/notices";
import { useEffect, useState } from "react";
import { Brain, ChevronRight, CircleAlert, FilePenLine, LoaderCircle, Search, Terminal, Wrench } from "lucide-react";
import type { ExecutionActivity, ExecutionStatus } from "../model/types";
import styles from "./ExecutionTimeline.module.css";
import { CodeBlock } from "../../../components/CodeBlock";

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

export function compactionLabel(context: Pick<ContextStatus, "compactionUpdatedAt">) {
  return Number.isFinite(Date.parse(context.compactionUpdatedAt || "")) ? "正在压缩上下文" : "正在准备压缩上下文";
}

export function ExecutionNotice({ text }: { text: string }) {
  return <div className={styles.failureDetail} role="status"><CircleAlert aria-hidden="true" /><span>{text}</span></div>;
}

export function ExecutionTimeline({
  status,
  summary = false,
  compaction,
}: {
  status: ExecutionStatus;
  summary?: boolean;
  compaction?: Pick<ContextStatus, "compactionUpdatedAt">;
}) {
  const active = !!compaction || status.active;
  const start = compaction ? compaction.compactionUpdatedAt : status.startedAt;
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    setExpanded(false);
    setNow(Date.now());
  }, [status.threadId, status.turnId]);

  useEffect(() => {
    if (!active || !start) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, start]);

  const failed = status.phase === "failed" || status.phase === "systemError";
  const interrupted = status.phase === "interrupted";
  const terminalIssue = failed || interrupted;
  const notices = executionNotices(status);
  const activities = status.activities || [];
  const startedAt = Date.parse(start || "");
  const elapsed = active
    ? Number.isFinite(startedAt) ? elapsedText(now - startedAt) : ""
    : Number.isFinite(status.durationMs) ? elapsedText(status.durationMs || 0) : "";
  const label = compaction ? compactionLabel(compaction) : status.phase === "submitted" ? "连接状态" : status.label.replace(/^Codex\s*/u, "");

  if (summary) return <p role="status">{label}{elapsed ? " · "+elapsed : ""}</p>;

  const progress = (
    <>
        {active
          ? <LoaderCircle className={styles.spinner} aria-hidden="true" />
          : terminalIssue
            ? <CircleAlert className={failed ? styles.failed : styles.interrupted} aria-hidden="true" />
            : null}
        <span>{label}</span>
        {elapsed ? <time>{elapsed}</time> : null}
    </>
  );
  return (
    <section className={styles.timeline} aria-label="Codex 工作过程">
      {compaction ? <div className={styles.header} role="status">{progress}</div> : <>
        <button className={styles.header} type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {progress}
          <ChevronRight className={expanded ? styles.expanded : ""} aria-hidden="true" />
        </button>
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
        {notices.map(notice => <ExecutionNotice key={notice} text={notice} />)}
      </>}
    </section>
  );
}
