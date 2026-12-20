import type { CodexModel } from "../model/types";
import { formatModelDisplayName } from "../model/modelDisplayName";
import styles from "./ModelSelect.module.css";

type Choice = { id: string; name: string };
export function ConfigurationSelect({ options, value, disabled, onChange, label = "配置", empty = "选择配置", allowNew = false }: {
  options: Choice[]; value: string; disabled: boolean; onChange: (id: string) => void;
  label?: string; empty?: string; allowNew?: boolean;
}) {
  const known = options.some(item => item.id === value);
  return <select className={styles.select} aria-label={label} value={known ? value : ""}
    disabled={disabled || (!allowNew && !options.length)} onChange={event => onChange(event.target.value)}>
    {allowNew || !known ? <option value="" disabled={!allowNew}>{empty}</option> : null}
    {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select>;
}

interface ModelSelectProps {
  currentModel: string;
  models: Pick<CodexModel, "id" | "model" | "displayName">[];
  label?: string;
  disabled: boolean;
  loading: boolean;
  changing: boolean;
  error: string;
  onChange: (model: string) => Promise<boolean> | void;
}

export function ModelSelect({
  currentModel, models, disabled, loading, changing, error, onChange, label = "切换模型",
}: ModelSelectProps) {
  return (
    <select
      className={styles.select}
      aria-label={label}
      title={error || "当前模型"}
      value={currentModel}
      disabled={disabled || loading || changing || !models.length}
      onChange={(event) => void onChange(event.target.value)}
    >
      {!currentModel ? <option value="">选择模型</option> : null}
      {currentModel && !models.some((entry) => entry.model === currentModel) ? <option disabled value={currentModel}>{formatModelDisplayName(currentModel)}</option> : null}
      {models.map((entry) => (
        <option key={entry.id} value={entry.model}>{formatModelDisplayName(entry.model, entry.displayName)}</option>
      ))}
    </select>
  );
}
