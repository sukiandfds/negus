import { ChevronRight } from "lucide-react";
import { formatRecordedTimestamp } from "../../shared/format/dateTime";
import type { ProjectEntry } from "./types";
import styles from "./ProjectPage.module.css";

interface EntrySummaryRowProps {
  entry: ProjectEntry;
  showUpdate?: boolean;
  onOpen: (entry: ProjectEntry) => void;
}

export function EntrySummaryRow({ entry, onOpen, showUpdate }: EntrySummaryRowProps) {
  return (
    <button className={styles.entryRow} type="button" onClick={() => onOpen(entry)}>
      <span className={styles.entryMain}>
        <span className={styles.entryMeta}>
          <span className={styles.entryId}>{entry.id}</span>
          <span>{entry.typeLabel}</span>
        </span>
        <strong className={styles.entryTitle}>{entry.title}</strong>
        <span className={styles.entrySummary}>{entry.summary}</span>
        {showUpdate && entry.updateSummary && <span className={styles.entrySummary}>{entry.updateSummary}</span>}
      </span>
      <span className={styles.entryAside}>
        <span className={styles.entryTags}>
          {entry.priority ? <span className={styles.priorityTag}>{entry.priority}</span> : null}
          <span className={`${styles.statusTag} ${styles[`status-${entry.status}`] || ""}`}>{entry.statusLabel}</span>
        </span>
        <time className={styles.entryTime} dateTime={entry.updatedAt || undefined}>
          {formatRecordedTimestamp(entry.updatedAt)}
        </time>
      </span>
      <ChevronRight className={styles.entryArrow} aria-hidden="true" />
    </button>
  );
}
