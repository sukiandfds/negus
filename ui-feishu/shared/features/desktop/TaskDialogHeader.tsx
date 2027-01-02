import { RefreshCw, X } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./TaskDialogHeader.module.css";

type Props = {
  name: string;
  title?: string;
  titleId?: string;
  busy: boolean;
  refresh: () => void;
  close: () => void;
  children?: ReactNode;
};

export function TaskDialogHeader({ name, title, titleId, busy, refresh, close, children }: Props) {
  return <header className={styles.header}>
    {children}
    <h2 id={titleId}>{title ?? name}</h2>
    <button type="button" aria-label={'刷新' + name} title={'刷新' + name} disabled={busy} onClick={refresh}>
      <RefreshCw size={17} aria-hidden="true" />
    </button>
    <button type="button" aria-label={'关闭' + name} onClick={close}><X size={20} aria-hidden="true" /></button>
  </header>;
}
