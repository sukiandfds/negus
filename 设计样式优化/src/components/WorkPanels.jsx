import {useState} from 'react';
import {ArrowUpRight, Check, MessageCircle, Search} from 'lucide-react';
import {projects,states} from '../data/jobs';
import {Avatar} from '../art/Avatars';
import {FileLink} from './Studio';

export function Inspector({job,data,decide,undo,preview}) {
  const [choice,setChoice]=useState('');
  const owner=data.person(job.owner);
  return <div className="inspector">
    <small className={'status'+job.state}>{states[job.state]} · {projects[job.project]}</small>
    <h2>{job.title}</h2>
    <button className="sourceLink" onClick={()=>data.chat(owner.id)}>
      <Avatar face={owner.face} size={30}/>{owner.name} · {job.time}<span>来源对话</span><ArrowUpRight size={15}/>
    </button>
    <p>{job.detail}</p>
    {job.file&&<FileLink file={job} data={data}/>}
    {job.count&&<p>已完成 {job.count[0]} / {job.count[1]} 项</p>}
    {job.state===0&&<>
      <div className="options">
        {job.options.map((option,i)=><button key={option} aria-pressed={option===choice} onClick={()=>setChoice(option)}>
          {job.id==='layout'&&(preview?preview(i):<div className={'sample sample'+i}>
            {['notes','product'].map(id=><div key={id}><Avatar face={data.person(id).face} size={24}/>{data.person(id).name}</div>)}
          </div>)}
          <span>{option}{option===choice&&<Check size={16}/>}</span>
        </button>)}
      </div>
      <p className="impact">{choice==='退回补充数据'?'这份简报将回到「进行中」，由运营管理补充数据。':job.result}</p>
      <button className="primary" disabled={!choice} onClick={()=>decide(job,choice)}>{choice?'确认选择 · '+choice:'请选择一项'}</button>
    </>}
    {job.decision&&<div className="decisionResult">您已选择「{job.decision}」<button onClick={()=>undo(job)}>撤销</button></div>}
    {job.state!==0&&<button className="option" onClick={()=>data.chat(owner.id)}><MessageCircle size={17}/>回到对话继续处理</button>}
  </div>;
}
export function Finder({data}) {
  const [query,setQuery]=useState('');
  const match=str=>str.toLowerCase().includes(query.trim().toLowerCase());
  const entries=data.people.filter(p=>match(p.name+' '+p.preview));
  const jobs=data.jobs.filter(j=>match(j.title+' '+j.detail+' '+projects[j.project]));
  const files=data.files.filter(j=>match(j.file));
  return <div className="finder">
    <label className="search"><Search size={17}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} autoFocus placeholder="搜索会话、任务或文件"/></label>
    {!entries.length&&!jobs.length&&!files.length&&<p className="empty">没有匹配的内容</p>}
    {!!entries.length&&<h4>会话</h4>}
    {entries.slice(0,query?entries.length:4).map(p=><button key={p.id} className="option" onClick={()=>data.chat(p.id)}><Avatar face={p.face} size={25}/>{p.name}</button>)}
    {!!jobs.length&&<h4>任务</h4>}
    {jobs.slice(0,query?jobs.length:3).map(j=><button key={j.id} className="option" onClick={()=>data.inspect(j)}>{j.title}<small>{states[j.state]}</small></button>)}
    {!!files.length&&<h4>文件</h4>}
    {files.map(j=><FileLink file={j} data={data} key={j.id}/>)}
  </div>;
}
