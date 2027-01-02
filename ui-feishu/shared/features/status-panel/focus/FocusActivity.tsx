import { devicePath } from '../../../shared/device';
import { ArrowUpRight, ChevronDown, Eye, EyeOff, Plus } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { chatUrl } from '../../../../../windows/server/conversations/links.mjs';
import { pushChatRoute } from '../../conversations/model/chatRoute';
import { localDay } from '../../../shared/format/dateTime';
import { ExpandableMatter, topicGroup } from '../TopicDetails';
import { CreateFocus, FocusDetails } from './FocusControl';
import { usePanelRows, usePanelSignal, usePanelExpansion } from '../panelCache';
import type { Context, DayRow, Goal } from './useFocus';

function Entry({ row, title, at, summary, source, goal, scope, id }: {
  scope: string; id: string;
  row: DayRow; title: string; at: string; summary?: string; source?: string; goal?: Goal;
}) {
  const [open, toggle] = usePanelExpansion(scope, row.id + ":" + id);
  const path = chatUrl(row);
  const href = path && devicePath(path);
  return <ExpandableMatter row={{ id: row.threadId, goal: !!goal, title, at, summary: [row.title,goal ? undefined : summary].filter(Boolean).join(' · '), stage: goal?.ended ? '已结束' : '' }}
    expanded={open} toggle={() => toggle(!open)}>
    <div className="focus-body">
      {goal && <FocusDetails goal={goal}/>}
      {source && <details><summary>查看原话</summary><blockquote>{source}</blockquote></details>}
      {href && <a href={href} onClick={e => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        pushChatRoute(href, {});
        window.dispatchEvent(new Event('negus:navigate'));
      }}>{row.title || '回到原对话'}<ArrowUpRight size={13}/></a>}
    </div>
  </ExpandableMatter>;
}

export function FocusActivity({ thread, conversationId, children }: Context & { children: ReactNode }) {
  const controls = useContext(CreateFocus);
  if (!controls) return children;
  return <DailyActivity thread={thread} conversationId={conversationId} {...controls}>{children}</DailyActivity>;
}

const positions = new Map<string, number>();
function DailyActivity({ thread, conversationId, children, create, visible, toggle }: Context & { children: ReactNode; create: () => void; visible: boolean; toggle: () => void }) {
  const [single, filter] = useState(false);
  const [limit, showMore] = useState(7);
  const scope = single ? thread : '*';
  const scopeBar = useRef<HTMLDivElement>(null);
  const positionKey = single ? JSON.stringify([thread, conversationId]) : '*';
  useLayoutEffect(() => {
    const body = scopeBar.current?.parentElement;
    if (!body) return;
    body.scrollTop = positions.get(positionKey) ?? 0;
    const remember = () => {
      positions.set(positionKey, body.scrollTop);
      if (positions.size > 128) positions.delete(positions.keys().next().value!);
    };
    body.addEventListener('scroll', remember);
    return () => body.removeEventListener('scroll', remember);
  }, [positionKey]);
  const signal = usePanelSignal(scope, 'topics');
  const { data, error, reload } = usePanelRows<DayRow>(thread, 'focusDaily', signal, single ? 'single' : '', conversationId);
  const days = new Map<string, DayRow[]>();
  for (const row of data || []) {
    if (single && (row.threadId !== thread || !row.goals.length && !row.items.length)) continue;
    if (!days.has(row.day)) days.set(row.day, []);
    days.get(row.day)!.push(row);
  }
  const label = visible ? '隐藏当前对话目标栏' : '显示当前对话目标栏';
  const Icon = visible ? Eye : EyeOff;
  const today = localDay(new Date());
  return <>
    <div ref={scopeBar} className="focus-scope">{['全部对话','当前对话'].map((label, i) =>
      <button key={label} aria-pressed={single === !!i} onClick={() => filter(!!i)}>{label}</button>)}</div>
    {single && <div className="focus-tools">
      <button className="sp-all" onClick={create}><Plus size={15}/>新建目标</button>
      <button className="icon-button" aria-label={label} title={label} aria-pressed={visible} onClick={toggle}>
        <Icon size={16} aria-hidden="true"/>
      </button>
    </div>}
    {error && <p role="alert">{error} <button className="sp-all" onClick={reload}>重试</button></p>}
    {!data && !error && <div aria-busy="true" className="sp-pending"/>}
    {[...days].slice(0,limit).map(([day, rows]) => <Day key={scope + day} scope={scope} day={day}>
      <summary>{topicGroup({ day, id: day, title: '', summary: '', mainline: '' }, today)}<ChevronDown size={16}/></summary>
      {rows.some(row => row.goals.length) && <h4>对话目标</h4>}
      {rows.flatMap(row => row.goals.map(g => <Entry scope={scope} key={row.threadId + g.id} row={row} {...g} goal={g}/>))}
      {([['future','未来预期工作'], ['idea','知识与想法'], ['other','其他交流']] as const).map(([kind,label]) => {
        const entries = rows.flatMap(row => row.items.filter(x => x.kind === kind)
          .map(x => <Entry scope={scope} id={x.id} key={row.threadId + x.id} row={row} title={x.text} source={x.source} at={x.at}/>));
        return entries.length ? <section key={kind}><h4>{label}</h4>{entries}</section> : null;
      })}
      {!single && rows.some(row => row.topics.length) && <h4>关键话题</h4>}
      {!single && rows.flatMap(row => row.topics.map(topic => <Entry scope={scope} key={row.threadId + ':' + topic.id} row={row} {...topic}/>))}
    </Day>)}
    {days.size > limit && <button className="sp-all" onClick={() => showMore(n => n + 7)}>查看更多日期</button>}
    {(single || !days.size && (data || error)) && children}
  </>;
}

function Day({ scope, day, children }: { scope: string; day: string; children: ReactNode }) {
  const [open, toggle] = usePanelExpansion(scope, day, true);
  return <details className="sp-section focus-day" open={open}
    onToggle={event => { if (event.target === event.currentTarget) toggle(event.currentTarget.open); }}>
    {children}
  </details>;
}
