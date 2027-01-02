import { CheckCircle2, CircleAlert, ListTodo, Pause, Play, Target, Users } from "lucide-react";
import { useState } from "react";
import type { GroupActiveWork, GroupAgent, GroupReadProgress, GroupSharedState } from "../model/types";
import styles from "./GroupCoordinationPanel.module.css";

const sourceLabel = (sequence?: number | null) => sequence ? `#${sequence}` : "";
const outcomeStateLabel = (state: string) => ({
  completed: "已完成", failed: "失败", interrupted: "已停止", queued: "排队中",
  starting: "正在启动", running: "执行中", stopping: "正在停止", recovering: "恢复中",
}[state] || "已结束");

export function holdLabel(hold?: GroupSharedState["hold"]) {
  if (!hold?.active) return "";
  if (hold.interrupted.some(item => item.stopVerified === false)) return "退出待核实";
  if (hold.interrupted.some(item => item.stopVerified == null)) return "正在停写";
  return "已停写";
}

export function GroupCoordinationPanel({
  shared, readProgress = [], agents, activeWorks = [], holdBusy = false,
  onHold, onReveal,
}: {
  shared?: GroupSharedState;
  readProgress?: GroupReadProgress[];
  agents: GroupAgent[];
  activeWorks?: GroupActiveWork[];
  holdBusy?: boolean;
  onHold: (active: boolean) => void;
  onReveal: (messageId?: string | null, sequence?: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const current = shared?.goal || null;
  const hold = shared?.hold || null;
  const activeDecisions = shared?.activeDecisions || [];
  const visibleDecisions = expanded ? activeDecisions : activeDecisions.slice(0, 5);
  const inactive = (shared?.decisions || []).filter(item => item.status !== "active");
  const visibleInactive = expanded ? inactive : inactive.slice(0, 3);
  const risks = shared?.openRisks || [];
  const visibleRisks = expanded ? risks : risks.slice(0, 4);
  const allOutcomes = shared?.taskOutcomes || [];
  const outcomes = expanded ? allOutcomes : allOutcomes.slice(0, 4);
  const hiddenCount = Math.max(0, activeDecisions.length - visibleDecisions.length)
    + Math.max(0, risks.length - visibleRisks.length)
    + Math.max(0, inactive.length - visibleInactive.length)
    + Math.max(0, allOutcomes.length - outcomes.length);
  const progressByAgent = new Map(readProgress.map(item => [item.agentId, item]));
  const workingByAgent = new Map(activeWorks.map(item => [item.agentId, item]));
  const basis = `共享依据：${current ? 1 : 0} 个目标 · ${activeDecisions.length} 条有效决定 · ${risks.length} 条未决风险`;

  return <div className={styles.root}>
    <section className={styles.section} aria-label="当前目标">
      <div className={styles.heading}>
        <span><Target size={15} />当前目标</span>
        {current?.inferred ? <em>自动归纳</em> : null}
      </div>
      {current ? <>
        <strong className={styles.goalTitle}>{current.title}</strong>
        <div className={styles.meta}>
          {current.sourceMessageId
            ? <button type="button" className={styles.source} onClick={() => onReveal(current.sourceMessageId, current.sourceSequence)}>
                原话 {sourceLabel(current.sourceSequence)}
              </button>
            : null}
          {current.constraints ? <span className={styles.clamp}>{current.constraints}</span> : null}
        </div>
      </> : <p className={styles.empty}>群里出现明确任务后，会自动归纳当前目标。</p>}
      <div className={styles.holdRow}>
        {hold?.active
          ? <span className={styles.holdActive}><Pause size={14} />{holdLabel(hold)}</span>
          : <span className={styles.holdIdle}>写入正常</span>}
        <button type="button" className={hold?.active ? styles.secondaryButton : styles.primaryButton}
          disabled={holdBusy} onClick={() => onHold(!hold?.active)}>
          {hold?.active ? <><Play size={14} />恢复写入</> : <><Pause size={14} />暂停写入</>}
        </button>
      </div>
      {hold?.active && hold.reason ? <p className={styles.holdReason}>{hold.reason}</p> : null}
      {hold?.active && hold.interrupted.length ? <p className={styles.detail}>
        停写时在途：{hold.interrupted.map(item => `${item.agentName} · ${item.detail || outcomeStateLabel(item.state)}${item.stopDetail ? " · " + item.stopDetail : ""}`).join("；")}
      </p> : null}
      <p className={styles.detail}>停写只作用于当前目标；恢复写入不会自动续跑已取消任务。</p>
    </section>

    <section className={styles.section} aria-label="有效决定">
      <div className={styles.heading}><span><CheckCircle2 size={15} />用户确认的决定</span><em>{activeDecisions.length}</em></div>
      {activeDecisions.length ? <ul className={styles.rows}>
        {visibleDecisions.map(item => <li key={item.id}>
          <button type="button" className={styles.rowButton} onClick={() => onReveal(item.sourceMessageId, item.sourceSequence)}>
            <span className={styles.clamp} title={item.text}>{item.text}</span>
            <small>{item.confirmedBy.name} {sourceLabel(item.sourceSequence)}</small>
          </button>
        </li>)}
      </ul> : <p className={styles.empty}>还没有从用户原话确认的决定。助手归纳会留在详情，不会写成决定。</p>}
      {visibleInactive.length ? <div className={styles.inactive}>
        {visibleInactive.map(item => <button type="button" key={item.id} className={styles.rowButton}
          onClick={() => onReveal(item.sourceMessageId, item.sourceSequence)}>
          <span className={styles.clamp}>{item.status === "withdrawn" ? "已撤回：" : "已替代："}{item.text}</span>
        </button>)}
      </div> : null}
    </section>

    <section className={styles.section} aria-label="未决风险">
      <div className={styles.heading}><span><CircleAlert size={15} />风险与待确认</span><em>{risks.length}</em></div>
      {risks.length ? <ul className={styles.rows}>
        {visibleRisks.map(item => <li key={item.id}>
          <button type="button" className={styles.rowButton}
            onClick={() => item.sourceMessageId && onReveal(item.sourceMessageId, item.sourceSequence)}>
            <span className={styles.clamp} title={item.text}>{item.text}</span>
            <small>{item.recordedBy.name}{item.sourceSequence ? ` · ${sourceLabel(item.sourceSequence)}` : ""}</small>
          </button>
        </li>)}
      </ul> : <p className={styles.empty}>当前没有记录的未决风险或阻塞。</p>}
    </section>

    {hiddenCount > 0 ? <button type="button" className={styles.expandButton} onClick={() => setExpanded(value => !value)}>
      {expanded ? "收起完整记录" : `展开其余 ${hiddenCount} 条共享记录`}
    </button> : null}

    <section className={styles.section} aria-label="最近成果">
      <div className={styles.heading}><span><ListTodo size={15} />最近任务成果</span><em>{outcomes.length}</em></div>
      {outcomes.length ? <ul className={styles.rows}>
        {outcomes.map(item => <li key={item.taskId}>
          <button type="button" className={styles.rowButton} disabled={!item.messageId} onClick={() => onReveal(item.messageId)}>
            <span className={styles.clamp}>{item.agentName || item.agentId} · {item.summary || item.title}</span>
            <small>{outcomeStateLabel(item.state)}</small>
          </button>
        </li>)}
      </ul> : <p className={styles.empty}>任务完成后，负责人会给出结果，详情保存在这里。</p>}
    </section>

    <section className={styles.section} aria-label="成员阅读与工作状态">
      <div className={styles.heading}><span><Users size={15} />成员依据与阅读进度</span><em>{agents.length}</em></div>
      <p className={styles.basis}>{basis}</p>
      <ul className={styles.members}>
        {agents.map(agent => {
          const progress = progressByAgent.get(agent.id);
          const work = workingByAgent.get(agent.id);
          const gap = progress?.pendingCount || 0;
          return <li key={agent.id}>
            <div className={styles.memberTop}>
              <strong>{agent.name}</strong>
              <span className={work ? styles.working : styles.idle}>{work ? "正在处理" : agent.label || "空闲"}</span>
            </div>
            <p>{progress ? `已读至 #${progress.readSequence}，最新 #${progress.latestSequence}，${gap ? `缺口 ${gap} 条（从 #${progress.nextSequence} 起）` : "已补齐"}` : "尚无阅读记录"}</p>
            {work?.workId ? <small>任务 {work.workId.slice(0, 8)}</small> : null}
          </li>;
        })}
      </ul>
    </section>
  </div>;
}
