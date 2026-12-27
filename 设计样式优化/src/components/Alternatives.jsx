import {useState} from 'react';
import {ArrowRight, ArrowUpRight, Check, ChevronRight, Search} from 'lucide-react';
import {Brand} from '../art/Range';
import {Avatar} from '../art/Avatars';
import {states} from '../data/jobs';
import {Inspector} from './WorkPanels';

function MessageSample({data,compact}) {
  return <div className={'printSample'+(compact?' compact':'')} aria-hidden="true">
    {['notes','product','engineer','manager','reviewer'].map(id=>{
      const person=data.person(id);
      return <div key={id}>
        <Avatar face={person.face} size={28}/>
        <div><b>{person.name}</b><small>{person.preview}</small></div>
        <time>{person.time}</time>
      </div>;
    })}
  </div>;
}

export function Brief({data,decide}) {
  const editions=data.jobs.filter(job=>job.options);
  const [index,setIndex]=useState(0);
  const current=editions[index];
  const article=current.id==='layout'
    ? {...current,detail:'同样的高度，舒展版能看 4 条消息，紧凑版能看 5 条。您更喜欢哪一种？'}
    : current;
  const pending=editions.filter(job=>!job.decision).length;
  const date=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
  return <main className="brief scroll">
    <div className="folio">
      <header className="mast">
        <div>今日签阅 <small>{date}</small></div>
        <strong>Negus</strong>
        <div>{pending?pending+' 件待签':'已全部签阅'}<small>本地预览</small></div>
      </header>
      <article className={'edition '+current.id}>
        <Inspector key={current.id} job={article} data={data} decide={decide}
          undo={job=>decide(job,'')} preview={i=><MessageSample data={data} compact={i===1}/>}/>
      </article>
      <nav aria-label="切换签阅事项" className="contents">
        {editions.map((job,i)=><button key={job.id} onClick={()=>setIndex(i)} aria-pressed={index===i}>
          {job.decision?<Check size={18}/>:<ArrowRight size={17}/>}
          <div><small>{job.decision||data.person(job.owner).name}</small>{job.title}</div>
        </button>)}
      </nav>
      <footer>团队动态</footer>
      {data.jobs.filter(j=>!j.options).map(job=>
        <button key={job.id} className="bulletin" onClick={()=>data.inspect(job)}>
          <time>{job.time}</time><span>{data.person(job.owner).name}</span>
          <b>{job.title}</b><small>{states[job.state]}</small><ArrowUpRight size={16}/>
        </button>)}
    </div>
  </main>;
}

// Adjacent seats stay fixed as filters and task states change.
const seats=[
  ['product',50,11],['engineer',80,21],['reviewer',88,50],['test',80,79],
  ['notes',50,89],['manager',20,79],['negus',12,50],['grok',20,21]
];
const colors=['#ffc070','#80cfff','#ff879e','#7ce4c0'];

export function Orbit({data}) {
  const [filter,setFilter]=useState(null);
  const [owner,setOwner]=useState(null);
  const visible=data.jobs.filter(job=>filter===null||job.state===filter);
  const selected=visible.filter(job=>job.owner===owner);
  function choose(id,jobs) {
    setOwner(null);
    if(jobs.length===1)data.inspect(jobs[0]);
    else if(owner!==id)setOwner(id);
  }
  return <main className="sky scroll">
    <header>
      <Brand/><b>Negus</b><span>团队星图</span>
      <small>本地预览</small>
      <button aria-label="搜索任务" onClick={()=>data.open('全局搜索')}><Search size={20}/></button>
    </header>
    <div className="constellation">
      <div className="orbitRing"/>
      <div className="orbitRing inner"/>
      <svg className="rays" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {seats.map(([id,x,y])=>{
          const job=visible.find(j=>j.owner===id);
          return job&&<path key={id} d={'M50 50 L'+x+' '+y} stroke={colors[job.state]} vectorEffect="non-scaling-stroke"/>;
        })}
      </svg>
      <button className="nucleus" aria-label="查看全部任务" onClick={()=>{setFilter(null);setOwner(null)}}>
        <Brand/><b>{visible.length} 项任务</b>
      </button>
      {seats.map(([id,x,y])=>{
        const person=data.person(id);
        const jobs=visible.filter(job=>job.owner===id);
        const first=jobs[0];
        const label=first?.count?first.step+' · '+first.count.join('/'):first?.title;
        return <button key={id} className="seat" disabled={!first}
          style={{left:x+'%',top:y+'%','--signal':colors[first?.state]}}
          onClick={()=>choose(id,jobs)}>
          <Avatar face={person.face} size={52}/>
          <b>{person.name}</b>
          {first&&<><small>{states[first.state]}{jobs.length>1?' +'+(jobs.length-1):''}</small>
            <span className="assignment">{label}</span></>}
        </button>;
      })}
      {selected.length>1&&<section className="pickJob">
        <b>{data.person(owner).name}</b>
        {selected.map(job=><button key={job.id} onClick={()=>{setOwner(null);data.inspect(job)}}>
          <small style={{color:colors[job.state]}}>{states[job.state]}</small>{job.title}<ChevronRight size={16}/>
        </button>)}
        <button onClick={()=>setOwner(null)}>收起</button>
      </section>}
    </div>
    <nav aria-label="按任务状态筛选">
      {['全部',...states].map((name,i)=>{
        const state=i===0?null:i-1;
        const total=state===null?data.jobs.length:data.jobs.filter(j=>j.state===state).length;
        return <button key={name} aria-pressed={filter===state} onClick={()=>{
          setFilter(state===filter?null:state);
          setOwner(null);
        }}>
          {i>0&&<i style={{background:colors[state]}}/>}{name} <b>{total}</b>
        </button>;
      })}
    </nav>
  </main>;
}
