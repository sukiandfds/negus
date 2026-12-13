import { ChevronRight } from "lucide-react";
import { formatRecordedTimestamp } from "../../shared/format/dateTime";
import type { ProjectEntry, EntryUpdate } from "./types";
import styles from "./ProjectPage.module.css";

interface UpdateLogPanelProps {
  updates: EntryUpdate[];
  entries: Map<string, ProjectEntry>;
  onOpen: (entry: ProjectEntry) => void;
}

export function UpdateLogPanel({ updates, entries, onOpen }: UpdateLogPanelProps) {
  if (!updates.length) return <p className={styles.empty}>暂无更新记录。</p>;
  return (
    <div className={styles.updateList}>
      {updates.slice(0, 8).map((update, index) => {
        const entry = update.entryId ? entries.get(update.entryId) : undefined;
        return (
          <button
            className={styles.updateRow}
            type="button"
            key={`${update.entryId || "update"}-${update.at || "unknown"}-${index}`}
            onClick={() => entry && onOpen(entry)}
            disabled={!entry}
          >
            <span className={styles.updateMeta}>
              <time dateTime={update.at || undefined}>{formatRecordedTimestamp(update.at)}</time>
              {update.entryId ? <span className={styles.entryId}>{update.entryId}</span> : null}
              <span className={`${styles.statusTag} ${styles[`status-${update.status}`] || ""}`}>{update.statusLabel}</span>
            </span>
            <strong>{update.change}</strong>
            <span>{update.userImpact}</span>
            {entry ? <ChevronRight className={styles.entryArrow} aria-hidden="true" /> : null}
          </button>
        );
      })}
    </div>
  );
}
