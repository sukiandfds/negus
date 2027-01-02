import { readStorage, writeStorage } from '../../shared/state/storage';
import { FocusActivity } from './focus/FocusActivity';
import { localDay } from '../../shared/format/dateTime';
import { ExpandableMatter, PeriodTopics, Requirement, TopicActions, TopicText, topicGroup, type MatterRow, type Topic } from './TopicDetails';
import { SmallTag } from '../../components/SmallTag';
import {usePanelRows,usePanelSignal} from './panelCache';
import { useMemo, useState, type ReactNode } from 'react';
import { Bolt, CalendarClock, ChevronDown, ChevronRight } from 'lucide-react';
import { recordUse } from '../../shared/api/recordUse';
import { postJson } from '../../shared/api/http';
import { compactionLabel, ExecutionTimeline } from '../execution/components/ExecutionTimeline';
import { scheduleLabel } from '../desktop/AutomationsWidget';
import { goalStatusLabels } from '../goals/model/types';
import type { ExecutionStatus } from '../execution/model/types';
import type { ContextStatus } from '../context-management/model/types';
import type { ThreadGoal } from '../goals/model/types';
import { Avatar } from '../../components/Avatar';
import { WorkOutputs } from './WorkOutputs';
import { DetailsDrawer, ProfileCard } from './DetailsDrawer';

import { timeOfDay } from '../../shared/format/dateTime';
import { ActivitySteps, Badge, type Step } from './ActivitySteps';
type Work = {id:string;steps:Step[]};
type Schedule = {id:string;name:string;schedule:string;status:string;nextRunAt:number|null;runs:{createdAt:number;status:string}[]};
type Task = {id:string;title:string;state:string;result:string;at:string;check?:{next:number;last?:number;text?:string;error?:string}};
type PanelProps = {
  agentId: string; subtitle?: string;
  actions: ReactNode;
  exitProps?: React.HTMLAttributes<HTMLElement>;
  thread: string; conversationId?: string; revision: string; name: string; connected: boolean; status: ExecutionStatus; context: ContextStatus;
  goal: ThreadGoal | null; onStop: () => Promise<boolean>; onClose: () => void; controls: ReactNode;
};
export function StatusPanel({agentId,subtitle,actions,exitProps,thread,conversationId='',revision,name,connected,status,context,goal,onStop,onClose,controls}:PanelProps){
  const [tab,select]=useState('activity'),[limit,more]=useState(30);
  const disclosureKey=JSON.stringify(['panel-open',thread,conversationId]);
  const [opened,setOpened]=useState<Set<string>>(()=>{
    const saved=readStorage<string[]>(disclosureKey,'session');
    return new Set(Array.isArray(saved)?saved:[]);
  });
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
  const byTurn = useMemo(() => new Map(history.data?.map(work => [work.id, work])), [history.data]);
  const live = current && status.active ? byTurn.get(status.turnId) : undefined;
  const currentDay = topics.today || localDay(new Date());
  const { groups, hasMore } = useMemo(() => {
    const groups = new Map<string, Topic[]>();
    let count = 0;
    for (const topic of topics.data || []) {
      if (!topic.kind && ++count > limit) continue;
      const label = topicGroup(topic, currentDay);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(topic);
    }
    return { groups, hasMore: count > limit };
  }, [topics.data, currentDay, limit]);
  const liveSteps=new Map((live?.steps||[]).map(s=>[s.id,s]));
  for(const step of current && status.active ? status.activities||[] : []){
    if(step.capabilities?.length)liveSteps.set(step.id,{id:step.id,at:step.updatedAt,tags:step.capabilities,command:step.command||liveSteps.get(step.id)?.command});
  }
  const disclosure=(id:string)=>({expanded:opened.has(id),toggle:()=>{
    const next=new Set(opened);
    if(next.has(id))next.delete(id);
    else { next.add(id); recordUse('topic_get'); }
    writeStorage(disclosureKey,[...next].slice(-256),'session');
    setOpened(next);
  }});
  function matter(row:MatterRow,key:string,turns:string[]){
    const steps = opened.has(key) ? turns.flatMap(id => byTurn.get(id)?.steps || []) : [];
    return <ExpandableMatter key={key} row={row} {...disclosure(key)}>
      {(row.requirements||(row.requirement?[row.requirement]:[])).map(value=><Requirement key={value} value={value}/>)}
      <TopicActions actions={row.actions} classified/>
      {turns.slice().reverse().map(id=><WorkOutputs key={id} revision={revision} thread={thread} turn={id} conversationId={conversationId}/>)}
      {!!steps.length&&<section><SmallTag>执行步骤</SmallTag><ActivitySteps steps={steps}/></section>}
    </ExpandableMatter>;
  }
  const profile = <ProfileCard name={name} avatar={<Avatar name={name} agentId={agentId} size="large"/>}>
    {tab === 'info' && subtitle}
    <span className="sp-connection"><Bolt size={15} color={connected ? 'var(--color-success)' : undefined}/>{connected ? '已连接' : '正在连接'}</span>
  </ProfileCard>;
  return <DetailsDrawer label="对话详情" exitProps={exitProps} tab={tab} actions={actions} onClose={onClose}
    navigation={Object.entries({activity:'活动',schedule:'日程',info:'会话信息'}).map(([key,label])=>
        <button key={key} aria-pressed={tab===key} onClick={()=>select(key)}>{label}</button>)}>
    {tab!=='activity' && profile}
    {tab==='activity'?<FocusActivity thread={thread} conversationId={conversationId}>
      {profile}
      {topics.error && <p role="alert">{topics.error}</p>}
      {current && status.active && <section className="sp-running"><h3>正在运行</h3>{!compact && <ExecutionTimeline status={status} summary/>}<div className="sp-steps"><ActivitySteps steps={[...liveSteps.values()]}/></div><button onClick={()=>void onStop()}>停止本轮</button></section>}
      {compact && <Badge kind="compact" label={compactionLabel(context)}/>}
      {goal?.threadId===thread && <p><Badge kind="goal" label={goalStatusLabels[goal.status]}/> {goal.displayObjective||goal.objective}</p>}
      {schedules.data && <details className="sp-section sp-schedules" data-empty={!schedules.data.length} open><summary>{schedules.data.length} 项日程<ChevronDown size={16}/></summary>{schedules.data.map(s=><div className="sp-entry" key={s.id}><i><CalendarClock size={17}/></i><div>{s.name}<small>{scheduleLabel(s.schedule)}</small></div></div>)}<button className="sp-all" onClick={()=>select('schedule')}>查看全部日程</button></details>}
      {(tasks.error||stopError) && <p role="alert">{tasks.error||stopError}</p>}
      {tasks.data?.map(t=><details className="sp-task" key={t.id}><summary><Badge kind="dispatch" label="后台任务"/><strong>{t.title}</strong>{t.check && t.state==='running' && <small>最迟 {timeOfDay(t.check.next)} 确认后台任务状态</small>}</summary>
        <p>{({queued:'等待派发',starting:'正在启动',running:'已派发后台任务',completed:'已完成',failed:'失败',interrupted:'已中断'} as Record<string,string>)[t.state]||t.state}</p>
        {['queued','starting','running','paused','recovering','needs-reconciliation'].includes(t.state)&&<button type="button" disabled={!connected} onClick={()=>void stopTask(t)}>停止此任务</button>}{t.result&&<p>{t.result}</p>}{t.check && t.state==='running' && <p>{t.check.error||t.check.text}{t.check.last?' · '+timeOfDay(t.check.last)+' 已检查':''}</p>}</details>)}
      {history.error?<p role="alert">{history.error}</p>:!topics.data&&!topics.error?<div aria-busy="true" className="sp-pending"/>:topics.data&&!groups.size?<p>暂无话题总结</p>:null}
      {!!groups.size && <h3 className="sp-history-heading">话题记录</h3>}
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
      {hasMore&&<button onClick={()=>more(limit+30)}>查看更多活动 <ChevronRight size={14}/></button>}
    </FocusActivity>:tab==='schedule'?<section className="sp-calendar"><h3><CalendarClock size={16}/>当前对话的日程</h3>{schedules.error&&<p role="alert">{schedules.error}</p>}{schedules.warnings.map(w=><p key={w}>{w}</p>)}
      {!schedules.error&&!schedules.data&&<div aria-busy="true" className="sp-pending"/>}
      {schedules.data&&!schedules.data.length&&!schedules.warnings.length&&<p className="sp-empty">暂无日程</p>}
      {schedules.data?.map(s=><details key={s.id}><summary>{s.name}<ChevronDown size={16}/></summary><p>{scheduleLabel(s.schedule)} · {s.status==='ACTIVE'?'已启用':s.status==='PAUSED'?'已暂停':s.status}</p>
        <p>下次运行：{s.nextRunAt&&s.status==='ACTIVE'?new Date(s.nextRunAt).toLocaleString():'未安排'}</p><h4>运行历史</h4>{s.runs.length?s.runs.map((r,i)=><p key={i}>{new Date(r.createdAt).toLocaleString()} · {r.status}</p>):<p>暂无运行记录</p>}</details>)}</section>:<section aria-label="会话信息">{controls}</section>}
  </DetailsDrawer>;
}
