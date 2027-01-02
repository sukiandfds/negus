import { copyWithFallback } from "../../../shared/api/clipboard";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Check, Copy, Edit3, GitBranch, ListChecks, RefreshCw, Quote } from "lucide-react";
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
}

export function MessageActions({ children, onSelect, selectDisabled = false, onQuote, quoteDisabled = false, text, forkable = false, forkDisabled = false, forking = false, onFork, editable = false, editDisabled = false, editing = false, onEdit, retryable = false, retrying = false, onRetry, shareable = false, threadId = "", groupShare, messageId = "" }: MessageActionsProps) {
  const [feedback, setFeedback] = useState<boolean>();
  const label = (normal: string) => feedback === undefined ? normal : (feedback ? "已复制" : "复制失败");
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
  }, []);

  const handleCopy = async (value: string) => {
    if (!value.trim()) return;
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    try {
      await copyWithFallback(value);
      setFeedback(true);
    } catch {
      setFeedback(false);
    }
    resetTimerRef.current = window.setTimeout(() => setFeedback(undefined), 1600);
  };

  return (
    <div className={styles.actions} aria-label="消息操作">
      <button
        className={styles.button}
        type="button"
        aria-label={label("复制内容")}
        title={label("复制内容")}
        disabled={!text.trim()}
        onClick={() => void handleCopy(text)}
      >
        {feedback === true ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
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
