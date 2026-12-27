import { devicePath } from '../../../shared/device';
import { chatUrl } from "../../../../../windows/server/conversations/links.mjs";
import { copyWithFallback } from "../../../shared/api/clipboard";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Check, Copy, Edit3, GitBranch, ListChecks, Link2, RefreshCw, Quote } from "lucide-react";
import { AgentMessageShareControl } from "../../agent-sharing/components/AgentMessageShareControl";
import styles from "./MessageActions.module.css";

interface MessageActionsProps {
  children?: ReactNode;
  onSelect?: () => void;
  selectDisabled?: boolean;
  onQuote?: () => void;
  quoteDisabled?: boolean;
  text: string;
  forkable?: boolean;
  forkDisabled?: boolean;
  forking?: boolean;
  onFork?: () => Promise<boolean>;
  editable?: boolean;
  editDisabled?: boolean;
  editing?: boolean;
  onEdit?: () => void;
  retryable?: boolean;
  retrying?: boolean;
  onRetry?: () => Promise<boolean>;
  shareable?: boolean;
  threadId?: string;
  groupShare?: { roomId: string; agentId: string };
  messageId?: string;
  copyLink?: boolean;
}

export function MessageActions({ children, onSelect, selectDisabled = false, onQuote, quoteDisabled = false, text, forkable = false, forkDisabled = false, forking = false, onFork, editable = false, editDisabled = false, editing = false, onEdit, retryable = false, retrying = false, onRetry, shareable = false, threadId = "", groupShare, messageId = "", copyLink }: MessageActionsProps) {
  const [feedback, setFeedback] = useState<{ kind: "content" | "link"; success: boolean }>();
  const site = window.location.origin;
  const showLink = copyLink !== undefined && !groupShare && /^https?:\/\//.test(site);
  const path = showLink && copyLink ? chatUrl({ threadId, messageId }) : undefined;
  const target = path ? new URL(devicePath(path), site) : undefined;
  if (target) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('thread') === threadId) {
      for (const key of ['agent', 'conversation', 'employee', 'employeeId', 'archived', 'details', 'view', 'task']) {
        const value = params.get(key);
        if (value) target.searchParams.set(key, value);
      }
    }
  }
  const link = target?.href || "";
  const label = (kind: "content" | "link", normal: string) => feedback?.kind === kind
    ? (feedback.success ? (kind === "link" ? "已复制消息链接" : "已复制") : "复制失败") : normal;
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
  }, []);

  const handleCopy = async (kind: "content" | "link", value: string) => {
    if (!value.trim()) return;
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    try {
      await copyWithFallback(value);
      setFeedback({ kind, success: true });
    } catch {
      setFeedback({ kind, success: false });
    }
    resetTimerRef.current = window.setTimeout(() => setFeedback(undefined), 1600);
  };

  return (
    <div className={styles.actions} aria-label="消息操作">
      <button
        className={styles.button}
        type="button"
        aria-label={label("content", "复制内容")}
        title={label("content", "复制内容")}
        disabled={!text.trim()}
        onClick={() => void handleCopy("content", text)}
      >
        {feedback?.kind === "content" && feedback.success ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
      {showLink ? <button disabled={!link} className={styles.button} type="button" aria-label={label("link", "复制消息链接")}
        title={label("link", "复制消息链接")} onClick={() => void handleCopy("link", link)}>
        {feedback?.kind === "link" && feedback.success ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
      </button> : null}
      {editable && onEdit ? (
        <button
          className={styles.button}
          type="button"
          aria-label={editing ? "正在编辑" : "重新编辑"}
          title={editing ? "正在编辑" : "重新编辑"}
          disabled={editing || editDisabled}
          onClick={onEdit}
        >
          <Edit3 aria-hidden="true" />
        </button>
      ) : null}
      {onSelect ? <button className={styles.button} type="button" aria-label="多选消息" title="多选消息" disabled={selectDisabled} onClick={onSelect}><ListChecks aria-hidden="true" /></button> : null}
      {onQuote ? <button className={styles.button} type="button" aria-label="引用这条消息" title="引用" disabled={quoteDisabled} onClick={onQuote}><Quote aria-hidden="true" /></button> : null}
      {forkable && onFork ? (
        <button
          className={styles.button}
          type="button"
          aria-label="从这里继续"
          title={forking ? "正在创建分支" : "从这里继续"}
          disabled={forking || forkDisabled}
          onClick={() => void onFork()}
        >
          <GitBranch aria-hidden="true" className={forking ? styles.spinning : undefined} />
        </button>
      ) : null}
      {shareable && messageId && (threadId || groupShare) ? (
        <AgentMessageShareControl
          className={styles.button}
          threadId={threadId}
          messageId={messageId}
          groupSource={groupShare}
        />
      ) : null}
      {retryable && onRetry ? (
        <button
          className={styles.button}
          type="button"
          aria-label={retrying ? "正在重新确认" : "重新确认指令"}
          title={retrying ? "正在重新确认" : "重新确认指令"}
          disabled={retrying}
          onClick={() => void onRetry()}
        >
          <RefreshCw aria-hidden="true" className={retrying ? styles.spinning : undefined} />
        </button>
      ) : null}
      {children}
    </div>
  );
}
