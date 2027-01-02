import type { ReactNode } from 'react';
import { ChevronRight, Code2, GitCommitHorizontal, MessageCircle, MessagesSquare, Rocket, Search, TestTubeDiagonal, Target } from 'lucide-react';
import { SmallTag, detailTone } from '../../components/SmallTag';
import { localDay } from '../../shared/format/dateTime';
import { timeOfDay } from '../../shared/format/dateTime';

type TopicAction = {kind:'change'|'commit';text:string;ref:string;at:string|null};
type TopicSource = {id:string;at?:string;day?:string;turnId?:string;summary?:string;requirement?:string};
type TopicItem = {id:string;title:string;stage?:string;decisions:string[];results:string[];pending:string[];requirements:string[];actions:TopicAction[];sources:TopicSource[]};
export type MatterRow={id:string;goal?:boolean;title:string;stage?:string;at?:string;summary?:string;requirements?:string[];requirement?:string;actions?:TopicAction[];turnIds?:string[]};
export type Topic = {matters?:MatterRow[];id:string;title:string;summary:string;mainline:string;at?:string;kind?:'daily'|'weekly'|'monthly';day?:string;period?:{key:string;end?:string};category?:string;stage?:string;requirement?:string;actions?:TopicAction[];turnIds?:string[];items?:TopicItem[]};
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
export function TopicText({text,compact=false}:{text:string;compact?:boolean}) {
  const parts=text.split(/(https?:\/\/[^\s，。]+|(?:[A-Za-z]:)?(?:[\w.@-]*[\\/])+[\w\p{Script=Han}@.-]+\.[a-zA-Z0-9]+(?:#[\w-]+)?)/gu);
  return parts.map((part,i)=>{
    if(i%2===0 || part.includes('://'))return part;
    return compact ? fileName(part) : <FileReference key={i} value={part}/>;
  });
}

export function Requirement({value}:{value:string}) {
  const id=value.match(/(?:^|[\\/])([A-Z]+-\d+)[\\/]/)?.[1];
  const name=fileName(value).replace(/\.md$/i,'');
  return <div className="sp-detail">
    <SmallTag>关联需求</SmallTag>
    <strong>{id ? `${id} · ${name}` : name}</strong>
    {name!==value && <FileReference value={value}/>}
  </div>;
}

export function TopicActions({actions=[],classified=false}:{actions?:TopicAction[];classified?:boolean}){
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
    {action.at && <time>{timeOfDay(action.at)}</time>}
    {action.ref && <FileReference value={action.ref}/>}
  </div>);
}

function stageLabel(stage = '') {
  return stage.trim().replace(/^(?:独审通过[，,、\s]*)?待(?:上线|发布)$/, '待上线');
}

export function ExpandableMatter({row,expanded,toggle,children,stable=true}:{row:MatterRow;expanded:boolean;toggle:()=>void;children:ReactNode;stable?:boolean}){
  const stage = stageLabel(row.stage), Icon = row.goal ? Target : topicIcon(stage);
  return <details className={'sp-work'+(stable?' matter':'')} open={expanded}>
    <summary className="sp-entry" onClick={e=>{
      if((e.target as Element).closest('summary')!==e.currentTarget)return;
      e.preventDefault();toggle();
    }}>
      {(stable||!expanded)&&<i data-morandi={detailTone(stage, 'icon')}><Icon size={16}/></i>}
      <span><span className="sp-topic-title"><strong>{row.title}</strong>
        {stage && !['闲聊','聊天'].includes(stage) && <SmallTag>{stage}</SmallTag>}
        {row.at&&<time>{timeOfDay(row.at)}</time>}</span>
        {(stable||!expanded)&&row.summary&&<small><TopicText text={row.summary} compact={!expanded}/></small>}
      </span>
    </summary>
    {expanded&&<div className={stable?'matter-body':'sp-expanded'}>{children}</div>}
  </details>;
}
export function PeriodTopics({items}:{items:TopicItem[]}){
  return items.map(item=><section className="sp-period" key={item.id}>
    <h4>{item.stage && <SmallTag>{stageLabel(item.stage)}</SmallTag>}{item.title}</h4>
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
export function topicGroup(topic:Topic,today:string){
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
