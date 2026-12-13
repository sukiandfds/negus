import { DeviceStatus } from "./components/DeviceStatus";
import { ProjectStatusControl } from "../project-status/ProjectStatusControl";
import type { DeviceInfo } from "./model/types";
import styles from "../settings/SettingsPage.module.css";

export function SystemPanel({ onClose, connected, device, projectId, projectRoot }: { onClose: () => void; connected: boolean; device: DeviceInfo | null; projectId: string; projectRoot: string }) {
  return <div className={styles.featurePanel}>
    <header className={styles.featureHeader}>
      <div><h1>设备与更新</h1><p>查看原电脑服务连接状态、项目状态和网页更新。</p></div>
      <button type="button" onClick={onClose}>返回消息</button>
    </header>
    <section className={styles.legacySection} aria-label="设备状态">
      <h2>设备连接</h2>
      <DeviceStatus name={device?.name} connected={connected} />
    </section>
    <section className={styles.legacySection} aria-label="项目状态">
      <h2>项目状态</h2>
      <ProjectStatusControl projectId={projectId} projectRoot={projectRoot} />
    </section>
  </div>;
}
