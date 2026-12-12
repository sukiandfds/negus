import { SmallTag, detailTone } from '../../components/SmallTag';
import {usePanelRows,usePanelSignal} from './panelCache';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Code2, GitCommitHorizontal, MessageCircle, MessagesSquare, Rocket, Search, TestTubeDiagonal, Bolt, CalendarClock, ChevronDown, ChevronRight, X } from 'lucide-react';
import { postJson } from '../../../shared/shared/api/http';
import { ExecutionTimeline } from '../../../shared/features/execution/components/ExecutionTimeline';
import { scheduleLabel } from '../../../shared/features/desktop/AutomationsWidget';
import { goalStatusLabels } from '../../../shared/features/goals/model/types';
import type { ExecutionStatus } from '../../../shared/features/execution/model/types';
import type { ContextStatus } from '../../../shared/features/context-management/model/types';
import type { ThreadGoal } from '../../../shared/features/goals/model/types';
import { Avatar } from '../../components/Avatar';
import { WorkOutputs } from './WorkOutputs';
import './panel.css';

import { ActivitySteps, Badge, time, type Step } from './ActivitySteps';
type Work = {id:string;steps:Step[]};
type TopicAction = {kind:'change'|'commit';text:string;ref:string;at:string|null};
type TopicSource = {id:string;at?:string;day?:string;turnId?:string;summary?:string;requirement?:string};
type TopicItem = {id:string;title:string;stage?:string;decisions:string[];results:string[];pending:string[];requirements:string[];actions:TopicAction[];sources:TopicSource[]};
type MatterRow={id:string;title:string;stage?:string;at?:string;summary?:string;requirements?:string[];requirement?:string;actions?:TopicAction[];turnIds?:string[]};
type Topic = {matters?:MatterRow[];id:string;title:string;summary:string;mainline:string;at?:string;kind?:'daily'|'weekly'|'monthly';day?:string;period?:{key:string;end?:string};category?:string;stage?:string;requirement?:string;actions?:TopicAction[];turnIds?:string[];items?:TopicItem[]};
function fileName(ref:string) {
  return ref.split('#')[0].split(/[\\/]/).pop() || ref;
}

function FileReference({value}:{value:string}) {
  const files=value.split(/[、，,;；\n]/).map(part=>part.trim()).filter(Boolean);
  const name=fileName(files[0] || value);
  const label=files.length>1 ? `${name} 等 ${files.length} 个文件` : name;
  if(label===value)return <code>{value}</code>;
  return <details className="sp-reference">
    <summary>{label}<ChevronRight size={13}/></summary>
    <code>{value}</code>
  </details>;
}

// Keep URLs intact. Only shorten file paths in prose, never modify the stored text.
function TopicText({text,compact=false}:{text:string;compact?:boolean}) {
  const parts=text.split(/(https?:\/\/[^\s，。]+|(?:[A-Za-z]:)?(?:[\w.@-]*[\\/])+[\w\p{Script=Han}@.-]+\.[a-zA-Z0-9]+(?:#[\w-]+)?)/gu);
  return parts.map((part,i)=>{
    if(i%2===0 || part.includes('://'))return part;
    return compact ? fileName(part) : <FileReference key={i} value={part}/>;
  });
}

function Requirement({value}:{value:string}) {
  const id=value.match(/(?:^|[\\/])([A-Z]+-\d+)[\\/]/)?.[1];
  const name=fileName(value).replace(/\.md$/i,'');
  return <div className="sp-detail">
    <SmallTag>关联需求</SmallTag>
    <strong>{id ? `${id} · ${name}` : name}</strong>
    {name!==value && <FileReference value={value}/>}
  </div>;
}

function TopicActions({actions=[],classified=false}:{actions?:TopicAction[];classified?:boolean}){
  const rows=classified ? actions.flatMap(action=>{
    if(action.kind==='commit')return [{action,rank:2}];
    const refs=action.ref.split(/[、，,;；\n]/).map(ref=>ref.trim()).filter(Boolean);
    const requirement=(ref:string)=>/(?:^|[/\\])docs[/\\]project-management[/\\](?:items[/\\]|INDEX\.md)/.test(ref);
    return [refs.filter(requirement),refs.filter(ref=>!requirement(ref))].flatMap((parts,rank)=>
      parts.length?[{action:{...action,ref:parts.join('、')},rank}]:[]);
  }).sort((a,b)=>a.rank-b.rank || (Date.parse(b.action.at||'')||0)-(Date.parse(a.action.at||'')||0))
    : actions.map(action=>({action,rank:action.kind==='commit'?2:1}));
  return rows.map(({action,rank},i)=><div className="sp-detail" key={i}>
    <SmallTag>{['需求更新','代码改动',classified?'代码提交':'提交'][rank]}</SmallTag>
    <strong><TopicText text={action.text}/></strong>
    {action.at && <time>{time(action.at)}</time>}
    {action.ref && <FileReference value={action.ref}/>}
  </div>);
}

function ExpandableMatter({row,expanded,toggle,children,stable=true}:{row:MatterRow;expanded:boolean;toggle:()=>void;children:ReactNode;stable?:boolean}){
  const stage=row.stage?.trim(), Icon=topicIcon(stage||'');
  return <details className={'sp-work'+(stable?' matter':'')} open={expanded}>
    <summary className="sp-entry" onClick={e=>{
      if((e.target as Element).closest('summary')!==e.currentTarget)return;
      e.preventDefault();toggle();
    }}>
      {(stable||!expanded)&&<i data-morandi={detailTone(stage, 'icon')}><Icon size={14}/></i>}
      <span><span className="sp-topic-title"><strong>{row.title}</strong>
        {stage && !['闲聊','聊天'].includes(stage) && <SmallTag>{stage}</SmallTag>}
        {row.at&&<time>{time(row.at)}</time>}</span>
        {(stable||!expanded)&&row.summary&&<small><TopicText text={row.summary} compact={!expanded}/></small>}
      </span>
    </summary>
    {expanded&&<div className={stable?'matter-body':'sp-expanded'}>{children}</div>}
  </details>;
}
function PeriodTopics({items}:{items:TopicItem[]}){
  return items.map(item=><section className="sp-period" key={item.id}>
    <h4>{item.stage && <SmallTag>{item.stage}</SmallTag>}{item.title}</h4>
    {([['关键决定',item.decisions],['进展与结果',item.results],['待办',item.pending]] as const).map(([label,facts])=>facts.length>0&&
      <div key={label}><SmallTag>{label}</SmallTag><ul>{facts.map(fact=><li key={fact}><TopicText text={fact}/></li>)}</ul></div>)}
    {item.requirements.map(value=><Requirement key={value} value={value}/>)}
    <details><summary>查看来源（{item.sources.length} 条）</summary>
      {item.sources.map((source,i)=><p key={i}>
        {source.at&&Number.isFinite(Date.parse(source.at))?<time dateTime={source.at} title={source.at}>{new Date(source.at).toLocaleString('zh-CN')}</time>:source.day||'日期未记录'} · <code>{source.id}</code>
        {source.turnId&&<> · 轮次 <code>{source.turnId}</code></>}
        {source.summary&&<><br/>{source.summary}</>}{source.requirement&&<><br/>关联需求：{source.requirement}</>}
      </p>)}
      <TopicActions actions={item.actions}/>
    </details>
  </section>);
}
const localDay=(value:Date)=>Number.isNaN(value.getTime())?'':`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;
function topicGroup(topic:Topic,today:string){
  if(topic.kind==='weekly'&&topic.period)return `周结 · ${topic.period.key} 至 ${topic.period.end}`;
  if(topic.kind==='monthly'&&topic.period){const [year,month]=topic.period.key.split('-');return `月结 · ${year}年${Number(month)}月`;}
  const day=topic.day??(topic.at?localDay(new Date(topic.at)):'');
  if(!day)return '日期未记录';
  if(day===today)return '今天';
  const yesterday=new Date(today+'T12:00:00');yesterday.setDate(yesterday.getDate()-1);
  if(day===localDay(yesterday))return '昨天';
  return new Date(day+'T12:00:00').toLocaleDateString('zh-CN',{month:'long',day:'numeric',...(day.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{})});
}
// Use the stated phase, never infer a successful release from the topic title.
function topicIcon(stage: string) {
  switch(stage) {
    case '已上线': case '已发布': return Rocket;
    case '已提交': case '已推送': return GitCommitHorizontal;
    case '分析': case '分析中': case '排查': case '排查中': return Search;
    case '测试': case '测试中': case '验证中': return TestTubeDiagonal;
    case '开发': case '开发中': case '实现中': return Code2;
    case '闲聊': case '聊天': case '': return MessageCircle;
    default: return MessagesSquare;
  }
}
type Schedule = {id:string;name:string;schedule:string;status:string;nextRunAt:number|null;runs:{createdAt:number;status:string}[]};
type Task = {id:string;title:string;state:string;result:string;at:string;check?:{next:number;last?:number;text?:string;error?:string}};
type PanelProps = {
  thread: string; conversationId?: string; revision: string; name: string; connected: boolean; status: ExecutionStatus; context: ContextStatus;
  goal: ThreadGoal | null; onStop: () => Promise<boolean>; onClose: () => void; controls: ReactNode;
};
export function StatusPanel({thread,conversationId='',revision,name,connected,status,context,goal,onStop,onClose,controls}:PanelProps){
  const [tab,select]=useState('activity'),[limit,more]=useState(30);
  const [opened,setOpened]=useState<Set<string>>(()=>new Set());
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape' && !document.querySelector('dialog[open]'))onClose();};
    const outside=(e:PointerEvent)=>{if(e.target instanceof Element && !panel.current?.contains(e.target) && !e.target.closest('[aria-label="对话详情"],[aria-label="查看助手状态"],.list-filters,dialog'))onClose();};
    document.addEventListener('keydown',key);document.addEventListener('pointerdown',outside);
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside);};
  },[onClose]);
  const current=!!thread && status.threadId===thread, compact=context.threadId===thread && context.phase==='compacting';
  const topicSignal=usePanelSignal(thread,'topics');
  const topics=usePanelRows<Topic>(thread,'topics',revision+topicSignal,'',conversationId);
  const history=usePanelRows<Work>(thread,'activity',revision,'',conversationId);
  const taskSignal=usePanelSignal(thread,'tasks'),scheduleSignal=usePanelSignal(thread,'schedules');
  const [stopError,setStopError]=useState('');
  const tasks=usePanelRows<Task>(thread,'tasks',taskSignal,'',conversationId);
  async function stopTask(task:Task){
    if(!window.confirm('停止后台任务「'+task.title+'」？'))return;
    try{await postJson('/api/session/status-panel?'+new URLSearchParams({threadId:thread,conversationId,section:'tasks',stop:task.id}),{});setStopError('');}
    catch(e){setStopError(e instanceof Error?e.message:String(e));}
  }
  const schedules=usePanelRows<Schedule>(thread,'schedules',scheduleSignal,'',conversationId);
  const allWorks=history.data||[];
  const live=current && status.active ? allWorks.find(w=>w.id===status.turnId) : undefined;
  const allTopics=topics.data||[];
  const currentDay=topics.today||localDay(new Date());
  const details=allTopics.filter(topic=>!topic.kind);
  const visibleDetails=new Set(details.slice(0,limit).map(topic=>topic.id));
  const works=allTopics.filter(topic=>topic.kind||visibleDetails.has(topic.id));
  const byTurn=new Map(allWorks.map(w=>[w.id,w]));
  const liveSteps=new Map((live?.steps||[]).map(s=>[s.id,s]));
  for(const step of current && status.active ? status.activities||[] : []){
    if(step.capabilities?.length)liveSteps.set(step.id,{id:step.id,at:step.updatedAt,tags:step.capabilities,command:step.command||liveSteps.get(step.id)?.command});
  }
  const groups=new Map<string,Topic[]>();
  for(const work of works){
    const label=topicGroup(work,currentDay), group=groups.get(label)||[];
    group.push(work);groups.set(label,group);
  }

  const disclosure=(id:string)=>({expanded:opened.has(id),toggle:()=>setOpened(ids=>{
    const next=new Set(ids);if(next.has(id))next.delete(id);else next.add(id);return next;
  })});
  function matter(row:MatterRow,key:string,turns:string[]){
    const steps=turns.flatMap(id=>byTurn.get(id)?.steps||[]);
    return <ExpandableMatter key={key} row={row} {...disclosure(key)}>
      {(row.requirements||(row.requirement?[row.requirement]:[])).map(value=><Requirement key={value} value={value}/>)}
      <TopicActions actions={row.actions} classified/>
      {turns.slice().reverse().map(id=><WorkOutputs key={id} revision={revision} thread={thread} turn={id} conversationId={conversationId}/>)}
      {!!steps.length&&<section><SmallTag>执行步骤</SmallTag><ActivitySteps steps={steps}/></section>}
    </ExpandableMatter>;
  }
  return <aside ref={panel} className="detail-panel status-panel" data-tab={tab} aria-label="对话详情">
    <nav aria-label="助手状态">
      {Object.entries({activity:'活动',schedule:'日程',info:'会话信息'}).map(([key,label])=>
        <button key={key} aria-pressed={tab===key} onClick={()=>select(key)}>{label}</button>)}
      <button className="icon-button" aria-label="关闭对话详情" onClick={onClose}><X size={18}/></button>
    </nav>
    <div className="sp-body" key={tab}>
    <div className="profile-card"><Avatar name={name} size="large"/><h3>{name}</h3><span className="sp-connection"><Bolt size={15} color={connected?'#55b947':undefined}/>{connected?'已连接':'正在连接'}</span></div>

    {tab==='activity'?<>
      {topics.error && <p role="alert">{topics.error}</p>}
      {current && status.active && <section className="sp-running"><h3>正在运行</h3><ExecutionTimeline status={status} contextStatus={context} compactSummary/><div className="sp-steps"><ActivitySteps steps={[...liveSteps.values()]}/></div><button onClick={()=>void onStop()}>停止本轮</button></section>}
      {compact && <Badge kind="compact" label="正在压缩上下文"/>}
      {goal?.threadId===thread && <p><Badge kind="goal" label={goalStatusLabels[goal.status]}/> {goal.displayObjective||goal.objective}</p>}
      {schedules.data && <details className="sp-section sp-schedules" data-empty={!schedules.data.length} open><summary>{schedules.data.length} 项日程<ChevronDown size={16}/></summary>{schedules.data.map(s=><div className="sp-entry" key={s.id}><i><CalendarClock size={17}/></i><div>{s.name}<small>{scheduleLabel(s.schedule)}</small></div></div>)}<button className="sp-all" onClick={()=>select('schedule')}>查看全部日程</button></details>}
      {(tasks.error||stopError) && <p role="alert">{tasks.error||stopError}</p>}
      {tasks.data?.map(t=><details key={t.id}><summary><Badge kind="dispatch" label="后台任务"/><strong>{t.title}</strong>{t.check && t.state==='running' && <small>最迟 {time(t.check.next)} 确认后台任务状态</small>}</summary>
        <p>{({queued:'等待派发',starting:'正在启动',running:'已派发后台任务',completed:'已完成',failed:'失败',interrupted:'已中断'} as Record<string,string>)[t.state]||t.state}</p>
        {['queued','starting','running'].includes(t.state)&&<button type="button" disabled={!connected} onClick={()=>void stopTask(t)}>停止此任务</button>}{t.result&&<p>{t.result}</p>}{t.check && t.state==='running' && <p>{t.check.error||t.check.text}{t.check.last?' · '+time(t.check.last)+' 已检查':''}</p>}</details>)}
      {history.error?<p role="alert">{history.error}</p>:!topics.data&&!topics.error?<p>正在读取话题…</p>:topics.data&&!works.length?<p>暂无话题总结</p>:null}
      {!!works.length && <h3 className="sp-history-heading">话题记录</h3>}
      {[...groups].map(([day,group])=><details className="sp-section" open key={day}><summary>{day}<ChevronDown size={16}/></summary>{group.map(w=>{
        if(!w.kind)return matter(w,w.id,w.turnIds||[w.id]);
        if(w.matters)return <ExpandableMatter key={w.id} row={{...w,stage:'',summary:w.matters.map(r=>r.title).join('、')}} {...disclosure(w.id)}>
          {w.matters.map(row=>matter(row,JSON.stringify([w.id,row.id]),row.turnIds||[]))}
        </ExpandableMatter>;
        return <ExpandableMatter key={w.id} row={{...w,at:w.period?undefined:w.at}} {...disclosure(w.id)} stable={false}>
          {w.items?<PeriodTopics items={w.items}/>:<>
            {w.summary&&<div className="sp-description"><TopicText text={w.summary}/></div>}
            {w.requirement&&<Requirement value={w.requirement}/>}
            <TopicActions actions={w.actions}/>
          </>}
        </ExpandableMatter>;})}</details>)}
      {details.length>limit&&<button onClick={()=>more(limit+30)}>查看更多活动 <ChevronRight size={14}/></button>}
    </>:tab==='schedule'?<section><h3>当前对话的日程</h3>{schedules.error&&<p role="alert">{schedules.error}</p>}{schedules.warnings.map(w=><p key={w}>{w}</p>)}
      {!schedules.error&&!schedules.data?<p>正在读取日程…</p>:null}
      {schedules.data&&!schedules.data.length&&!schedules.warnings.length&&<p>暂无日程</p>}
      {schedules.data?.map(s=><details key={s.id}><summary>{s.name}</summary><p>{scheduleLabel(s.schedule)} · {s.status==='ACTIVE'?'已启用':s.status==='PAUSED'?'已暂停':s.status}</p>
        <p>下次运行：{s.nextRunAt&&s.status==='ACTIVE'?new Date(s.nextRunAt).toLocaleString():'未安排'}</p><h4>运行历史</h4>{s.runs.length?s.runs.map((r,i)=><p key={i}>{new Date(r.createdAt).toLocaleString()} · {r.status}</p>):<p>暂无运行记录</p>}</details>)}</section>:<section aria-label="会话信息">{controls}</section>}
    </div>
  </aside>;
}
