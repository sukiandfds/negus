import type { CodexModel } from "../model/types";
import { formatReasoningEffort, reasoningEffortDescription } from "../model/reasoningEffortLabels";
import styles from "./ModelSelect.module.css";

interface ReasoningEffortSelectProps {
  currentModel: CodexModel | undefined;
  currentEffort: string;
  disabled: boolean;
  loading: boolean;
  changing: boolean;
  error: string;
  onChange: (reasoningEffort: string) => Promise<boolean>;
}

export function ReasoningEffortSelect({
  currentModel, currentEffort, disabled, loading, changing, error, onChange,
}: ReasoningEffortSelectProps) {
  const options = currentModel?.supportedReasoningEfforts || [];
  const manual = currentModel?.manualEfforts || [];
  const selected = currentEffort;

  return (
    <select
      className={styles.select}
      aria-label="调整推理强度"
      title={error || `推理强度：${formatReasoningEffort(selected) || "可选档位尚未确认"}`}
      value={selected}
      disabled={disabled || loading || changing || (!options.length && !manual.length)}
      onChange={(event) => void onChange(event.target.value)}
    >
      <option value="">{loading ? "加载中…" : options.length ? "自动" : "自动（档位未确认）"}</option>
      {selected && !manual.includes(selected) && !options.some(entry => entry.reasoningEffort === selected) && (
        <option value={selected}>{formatReasoningEffort(selected)} · 未确认</option>
      )}
      {manual.map(value => <option key={value} value={value}>{formatReasoningEffort(value)} · 未确认</option>)}
      {options.map((entry) => {
        const description = reasoningEffortDescription(entry.reasoningEffort);
        return (
          <option key={entry.reasoningEffort} value={entry.reasoningEffort}>
            {formatReasoningEffort(entry.reasoningEffort)}{description ? ` · ${description}` : ""}
          </option>
        );
      })}
    </select>
  );
}
