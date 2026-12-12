import {useState} from 'react';
import {TopicText,Requirement,FileReference} from './parts';
import {ActivitySteps,time} from '../../src/features/status-panel/ActivitySteps';
import './proposal.css';
export function Matter({row,steps=[],outputs,icon:Icon,children}:any){
  const [open,toggle]=useState(false);
  const actions=[...(row.actions||[])].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  return <details open={open} className="sp-work matter">
    <summary className="sp-entry" onClick={e=>{e.preventDefault();toggle(!open)}}>
      <i><Icon size={18}/></i><span><span className="sp-topic-title"><strong>{row.title}</strong>
      {row.stage&&<span className="sp-tag">{row.stage}</span>}<time>{time(row.at)}</time></span>
      <small><TopicText text={row.summary} compact/></small></span>
    </summary>
    {open&&<div className="matter-body">{children||<>
      {(row.requirements||[row.requirement].filter(Boolean)).map((ref:string)=><Requirement key={ref} value={ref}/> )}
      {['需求更新','代码改动','代码提交'].map(label=>actions.filter(a=>(a.kind==='commit'?'代码提交':a.kind==='change'&&a.ref.startsWith('docs/project-management/items/')?'需求更新':'代码改动')===label).map(a=><div className="sp-detail" key={a.at+a.ref}>
        <span className="sp-tag">{label}</span><strong><TopicText text={a.text}/></strong><time>{time(a.at)}</time><FileReference value={a.ref}/></div>))}
      {outputs}{steps.length>0&&<section><span className="sp-tag">执行步骤</span><ActivitySteps steps={steps}/></section>}
    </>}</div>}</details>
}
