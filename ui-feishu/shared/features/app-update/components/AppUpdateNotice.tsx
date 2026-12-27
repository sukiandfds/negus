import { useAppUpdate } from "../hooks/useAppUpdate";
import styles from "./AppUpdateNotice.module.css";

interface RefreshNoticeProps {
  title: string;
  detail: string;
  actionLabel: string;
  actionPending?: boolean;
  onAction: () => void;
}

export function RefreshNotice({
  title,
  detail,
  actionLabel,
  actionPending = false,
  onAction,
}: RefreshNoticeProps) {
  return (
    <aside data-presence="" className={styles.notice} role="alert" aria-live="polite">
      <div className={styles.copy}>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <button type="button" disabled={actionPending} onClick={onAction}>
        {actionLabel}
      </button>
    </aside>
  );
}

export function AppUpdateNotice() {
  const update = useAppUpdate();
  if (!update.updateAvailable) return null;

  return (
    <RefreshNotice
      title="网页已更新"
      detail="空闲时自动刷新，您也可以现在刷新。"
      actionLabel={update.applying ? "正在刷新…" : "刷新网页"}
      actionPending={update.applying}
      onAction={update.applyUpdate}
    />
  );
}
