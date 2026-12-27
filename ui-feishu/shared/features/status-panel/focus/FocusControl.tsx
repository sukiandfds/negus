import { goalFields } from '../../../../../windows/server/status-panel/focus-fields.mjs';
import { useDismissibleLayer } from '../../../shared/hooks/useDismissibleLayer';
import type { ConversationStore } from '../../conversations/state/conversationStore';
import { usePresence } from '../../../shared/hooks/useMotion';
import { ChevronDown, Ellipsis, Target } from 'lucide-react';
import { createContext, useImperativeHandle, useRef, useState, type Ref } from 'react';
import styles from '../../goals/components/GoalControl.module.css';
import { useFocus, type Context, type Goal } from './useFocus';
import './focus.css';

export function FocusDetails({ goal }: { goal: Goal }) {
  const { constraints } = goalFields(goal);
  return constraints ? <p><b>关键限制</b>{constraints}</p> : null;
}

export const CreateFocus = createContext<{ create: () => void; visible: boolean; toggle: () => void } | null>(null);
export function FocusControl({ref, ...context}: Context & {store: ConversationStore; ref?: Ref<() => void>}) {
  const { current, goals, revision, busy, change, error, loadError, clearFailure, reload } = useFocus(context);
  const [open, toggle] = useState(false);
  const [expanded, expand] = useState(false);
  const [edit, start] = useState<{ goal?: Goal; revision?: number }>();
  const root = useRef<HTMLDivElement>(null);
  useDismissibleLayer({
    active: (open || expanded) && !edit && !busy,
    isInside: target => target instanceof Node && !!root.current?.contains(target),
    onDismiss: () => { toggle(false); expand(false); },
  });
  const shown = current || goals[0];
  const headline = shown && goalFields(shown).title;
  const hasRecent = goals.some(g => !g.ended && g !== shown && goalFields(g).title !== headline);
  const recent: Goal[] = [];
  const titles = new Set([headline]);
  if (expanded) for (const goal of goals) {
    if (goal.ended || goal === shown) continue;
    const title = goalFields(goal).title;
    if (titles.has(title)) continue;
    titles.add(title);
    recent.push(goal);
    if (recent.length === 2) break;
  }
  const body = usePresence(open && !!(shown || edit));
  const outdated = edit?.revision != null && revision !== edit.revision;
  const modify = (goal?: Goal) => { expand(false); clearFailure(); start({ goal, revision }); toggle(true); };
  useImperativeHandle(ref, () => () => modify(), [revision]);
  if (!shown && !edit && revision == null) return null;
  return <div ref={root} className={styles.root + ' focus-summary'} aria-label="对话目标">
    {shown ? <div className={styles.row + ' focus-line'}>
      <Target aria-hidden="true"/>
      <button type="button" disabled={!!edit || !hasRecent} className={styles.summary} onClick={() => { toggle(false); expand(!expanded); }} aria-expanded={expanded} title={headline}>
        {shown.ended && <strong>已结束</strong>}<span className={styles.objective}>{headline}</span>
        {hasRecent && <ChevronDown size={15}/>}
      </button>
      <button type="button" className="focus-more" aria-label="目标详情与历史" aria-expanded={open}
        disabled={!!edit} onClick={() => { expand(false); toggle(!open); }}><Ellipsis size={16}/></button>
    </div> : <div className={styles.row + ' focus-line'}>
      <Target aria-hidden="true"/>
      <button className={styles.summary} disabled={!!edit} onClick={() => modify()}>新建目标</button>
    </div>}
    {expanded && hasRecent && <div className="focus-options">{recent.map(goal => <button type="button" className="focus-recent" key={goal.id}
      disabled={busy} onClick={async () => { if (await change('switch', goal.id)) expand(false); }}>
      {goalFields(goal).title}
    </button>)}</div>}
    {body.shown && <div {...body.exitProps} className="focus-body" onKeyDown={event => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        if (edit) { start(undefined); clearFailure(); } else toggle(false);
      }
    }}>
      {edit ? <form key={edit.goal?.id || "new"} onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget), field = (key: string) => String(form.get(key) || '').trim();
        if (await change(edit.goal ? 'edit' : 'create', edit.goal?.id, {
          title: field('title'), constraints: field('constraints'),
        }, edit.revision)) start(undefined);
      }}>
        <label>一句话目标<input name="title" maxLength={240} required pattern=".*\S.*" defaultValue={edit.goal && goalFields(edit.goal).title} autoFocus/></label>
        <label>关键限制<textarea name="constraints" rows={2} maxLength={9600}
          defaultValue={edit.goal && goalFields(edit.goal).constraints}/></label>
        {(error || loadError) && <p className={styles.error} role="alert">{error || loadError}</p>}
        {loadError && revision == null && <button type="button" onClick={reload}>重试</button>}
        {outdated && <p role="alert">目标已更新，请取消后重新编辑。</p>}
        <div className={styles.actions + " focus-actions"}><button disabled={busy || outdated || revision == null} type="submit">保存</button>
          <button disabled={busy} type="button" onClick={() => { start(undefined); clearFailure(); }}>取消</button></div>
      </form> : shown && <>
      {goals.length > 1 && <label>全部目标
        <select aria-label="切换目标" value={current?.id || ''} disabled={busy || !!edit} onChange={event => {
          const selected = goals.find(g => g.id === event.target.value);
          if (selected) void change(selected.ended ? 'resume' : 'switch', selected.id);
        }}>
          {!current && <option disabled value="">选择目标</option>}
          {goals.map(g => <option key={g.id} value={g.id}>{g.ended ? '恢复 · ' : ''}{goalFields(g).title}</option>)}
        </select></label>}
        <strong>{headline}</strong>
        <FocusDetails goal={shown}/>
        {shown.source && <details><summary>查看原话</summary><blockquote>{shown.source}</blockquote></details>}
        <div className={styles.actions + " focus-actions"}>
          {!shown.ended && <button disabled={busy} onClick={() => modify(shown)}>修正目标</button>}
          <button disabled={busy} onClick={() => modify()}>新建目标</button>
          <button disabled={busy} onClick={() => void change(shown.ended ? 'resume' : 'end', shown.id)}>{shown.ended ? '恢复目标' : '结束目标'}</button>
        </div>
      </>}
    </div>}
    {!edit && error && <p className={styles.error} role="alert">{error}</p>}
  </div>;
}
