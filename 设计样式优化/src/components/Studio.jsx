import {useState} from 'react';
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight,
  CircleAlert, CircleCheck, CircleDashed, Columns3, FileText, Folder,
  Inbox, LayoutDashboard, ListChecks, MessageCircle, Moon, PanelLeft, Plus,
  Search, Settings, Sparkles, Star, Sun, UsersRound, X
} from 'lucide-react';
import {Avatar} from '../art/Avatars';
import {Range,Brand} from '../art/Range';
import {projects,states} from '../data/jobs';
import {IconButton} from './Navigation';

const views=[['总览',LayoutDashboard],['看板',Columns3],['专注',Sparkles]];
const links=[['总览',LayoutDashboard],['消息',MessageCircle],['任务',ListChecks],['工作伙伴',UsersRound],['收藏',Star]];
const signs=[Inbox,CircleDashed,CircleAlert,CircleCheck];

export function Sidebar({data,section,go,open,selectProject,project,close}) {
  const [expanded,setExpanded]=useState(true);
  const unread=data.people.reduce((sum,p)=>sum+(p.archived?0:p.unread||0),0);
  return <div className="sideContent">
    <header><Brand/><b>Negus</b>{close&&<IconButton icon={X} label="关闭" onClick={close}/>}</header>
    <button className="jump" onClick={()=>open('全局搜索')}><Search size={17}/>搜索<kbd>⌘ K</kbd></button>
    <div className="sideLinks">
      {links.map(([name,Icon])=><button key={name} aria-pressed={section===name&&project===null} onClick={()=>go(name)}>
        <Icon size={19}/>{name}
        {name==='消息'&&unread>0&&<em>{unread}</em>}
      </button>)}
    </div>
    <button className="sideHeading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      我的项目 {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}
    </button>
    {expanded&&<div className="sideLinks projects">{projects.map((title,id)=>
      <button key={title} aria-pressed={project===id} onClick={()=>selectProject(id)}>
        <Folder className={'project'+id} size={18}/>{title}
      </button>)}</div>}
    <div className="spacer"/>
    <div className="sideLinks utility">
      <button onClick={()=>open('工具与归档')}><PanelLeft size={17}/>更多工具</button>
      <a href="./第一版.html" target="_blank" rel="noreferrer">查看第一版 <ArrowUpRight size={14}/></a>
    </div>
    <footer><Avatar face="me" size={34}/><div><b>Hans</b><small>个人工作空间</small></div>
      <IconButton icon={Settings} label="设置" onClick={()=>open('设置')}/></footer>
  </div>;
}
export function MobileNav({section,go}) {
  return <nav className="mobileNav">{links.slice(0,4).map(([name,Icon])=>
    <button key={name} aria-pressed={section===name} onClick={()=>go(name)}><Icon size={21}/>{name}</button>)}</nav>;
}
export function ViewSwitch({view,switchView}) {
  return <nav className="viewSwitch" aria-label="切换工作视图">
    {views.map(([name,Icon])=><button aria-pressed={view===name} key={name} onClick={()=>switchView(name)}><Icon size={15}/>{name}</button>)}
  </nav>;
}

function Heading({title,number,more,go}) {
  return <header className="sectionTitle">
    <h2>{title}</h2>{number!==undefined&&<span>{number}</span>}
    {more&&<button onClick={go}>{more}<ChevronRight size={14}/></button>}
  </header>;
}
function Progress({job}) {
  return <span className={'progress status'+job.state}>
    {job.count&&job.state===1?<><span><i style={{width:job.count[0]/job.count[1]*100+'%'}}/></span>{job.count.join(' / ')}</>:states[job.state]}
  </span>;
}
export function TaskList({data,full=false,go,project,filter,setFilter}) {
  const filtered=data.jobs.filter(j=>project===null||j.project===project);
  const displayed=full?[0,1,2,3]:[1,2,3];
  const active=displayed.includes(filter)?filter:1;
  const rows=filtered.filter(j=>j.state===active);
  return <section className="taskList">
    {!full&&<Heading title="任务进展" more="全部任务" go={()=>{setFilter(active);go('任务')}}/>}
    <div className="statusNav">{displayed.map(index=><button key={index} aria-pressed={active===index} onClick={()=>setFilter(index)}>
      {states[index]}<span>{filtered.filter(job=>job.state===index).length}</span>
    </button>)}</div>
    {rows.map(j=>{
      const owner=data.person(j.owner);
      return <button key={j.id} className="jobRow" onClick={()=>data.inspect(j)}>
        <Avatar face={owner.face} size={35}/>
        <span className="entryText"><b>{j.title}</b><small>{owner.name} · {j.step||projects[j.project]}</small></span>
        <Progress job={j}/><ChevronRight size={15}/>
      </button>;
    })}
    {!rows.length&&<p className="empty">这里没有{states[active]}的任务</p>}
  </section>;
}
function Overview({data,go,filter,setFilter}) {
  const pending=data.jobs.filter(j=>j.state===0);
  const running=data.jobs.filter(j=>j.state===1);
  const failed=data.jobs.filter(j=>j.state===2);
  return <>
    <div className="greeting">
      <Range/>
      <div><small>12 月 12 日　星期六</small>
        <h1>下午好，Hans</h1>
        <div className="glance">
          <button onClick={()=>{setFilter(0);go('任务')}}>{pending.length} 待确认</button>
          <button onClick={()=>{setFilter(1);go('任务')}}>{running.length} 进行中</button>
          {!!failed.length&&<button onClick={()=>{setFilter(2);go('任务')}}>{failed.length} 已暂停</button>}
        </div>
      </div>
    </div>
    <div className="overviewGrid">
      <div>
        <section className="pending">
          <Heading title="等我确认" number={pending.length}/>
          {pending.map(j=>{
            const owner=data.person(j.owner);
            return <button className="decision" key={j.id} onClick={()=>data.inspect(j)}>
              <Avatar face={owner.face} size={42}/>
              <span className="entryText"><b>{j.title}</b><small>{owner.name} · {projects[j.project]} · {j.time}</small></span>
              <span className="decide">{j.action}<ArrowRight size={15}/></span>
            </button>;
          })}
          {!pending.length&&<div className="cleared"><CircleCheck size={20}/>已全部处理<button onClick={()=>{setFilter(3);go('任务')}}>查看记录</button></div>}
        </section>
        <TaskList {...{data,go,filter,setFilter}} project={null}/>
      </div>
      <div className="rightColumn">
        <Heading title="最近消息" more="全部消息" go={()=>go('消息')}/>
        {data.people.filter(p=>!p.archived).slice(0,4).map(p=>
          <button className="recent" key={p.id} onClick={()=>data.chat(p.id)}>
            <Avatar face={p.face} size={37} active={p.resident}/>
            <span className="entryText"><b>{p.name}</b><small>{p.preview}</small></span>
            <span className="timestamp">{p.time}{p.unread>0&&<i/>}</span>
          </button>)}
        <div className="recentFiles">
          <Heading title="最近文件" more="全部文件" go={()=>data.open('全部文件')}/>
          {data.files.slice(0,3).map(f=><FileLink file={f} key={f.file} data={data}/>)}
        </div>
      </div>
    </div>
  </>;
}

export function FileLink({file,data}) {
  return <button className="fileLink" onClick={()=>data.read(file)}>
    <FileText size={17}/><span>{file.file}</span><time>{file.time}</time>
  </button>;
}
function Board({data}) {
  const {scope,setScope,column,setColumn}=data;
  const jobs=data.jobs.filter(j=>scope===null||j.project===scope);
  return <div className="board">
    <header><h1>项目看板</h1>
      <select aria-label="切换项目" value={scope??'all'} onChange={e=>setScope(e.target.value==='all'?null:Number(e.target.value))}>
        <option value="all">全部项目</option>
        {projects.map((name,i)=><option value={i} key={name}>{name}</option>)}
      </select>
    </header>
    <div className="columnNav">{states.map((name,i)=><button key={name} aria-pressed={column===i} onClick={()=>setColumn(i)}>{name}</button>)}</div>
    <div className="lanes">
      {states.map((name,i)=>{
        const Icon=signs[i],rows=jobs.filter(j=>j.state===i);
        return <section key={i} className={'lane status'+i+(column===i?' visibleLane':'')}>
          <h3><Icon size={17}/>{name}<span>{rows.length}</span></h3>
          {rows.map(j=><button className="ticket" key={j.id} onClick={()=>data.inspect(j)}>
            <small><Folder size={14}/>{projects[j.project]}</small><b>{j.title}</b>
            <p>{j.decision||j.step||j.detail}</p>
            {j.state===1&&j.count&&<Progress job={j}/>}
            <footer><Avatar size={23} face={data.person(j.owner).face}/>{data.person(j.owner).name}<time>{j.time}</time></footer>
          </button>)}
          {!rows.length&&<p className="empty">暂无任务</p>}
        </section>;
      })}
    </div>
  </div>;
}
function Focus({data,dispatch}) {
  const {text,setText,who,setWho}=data;
  const employees=data.people.filter(p=>p.kind==='员工');
  return <div className="focusMode">
    <Brand/><h1>今天想推进什么？</h1>
    <form onSubmit={e=>{e.preventDefault();if(text.trim())dispatch(who,text)}}>
      <textarea autoFocus placeholder="写下想法、粘贴链接，或直接描述一项工作…" rows={4} value={text} onChange={e=>setText(e.target.value)}/>
      <footer><Avatar face={data.person(who).face} size={28}/>
        <select aria-label="选择工作伙伴" value={who} onChange={e=>setWho(e.target.value)}>
          {employees.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="primary" disabled={!text.trim()}>放入对话草稿 <ArrowRight size={16}/></button>
      </footer>
    </form>
    <div className="prompts">
      {[
        ['notes','整理资料','帮我整理下面的资料，列出关键结论和来源。'],
        ['product','分析需求','从用户视角分析这个需求，给我两种方案。'],
        ['reviewer','检查风险','帮我检查下面方案的风险，并按影响程度排列。']
      ].map(([id,label,prompt])=><button key={id} onClick={()=>{setWho(id);setText(t=>t.startsWith(prompt)?t:t?prompt+'\n'+t:prompt)}}>{label}</button>)}
    </div>
    <div className="continue">
      <Heading title="继续上次的工作"/>
      {data.jobs.filter(j=>j.state===0||j.state===2).slice(0,3).map(j=>
        <button key={j.id} onClick={()=>data.inspect(j)}><Avatar face={data.person(j.owner).face} size={26}/><b>{j.title}</b><small>{states[j.state]}</small><ArrowUpRight size={16}/></button>)}
    </div>
  </div>;
}

export function Studio({view,switchView,section,go,open,project,data,filter,setFilter,dispatch,dark,changeTheme}) {
  const home=section==='总览';
  return <main className="studio">
    <header className="topbar">
      <button className="mobileIdentity" aria-label="打开功能菜单" onClick={()=>open('功能导航')}><Avatar face="me" size={32}/></button>
      {home?<ViewSwitch {...{view,switchView}}/>:<h2>{projects[project]||'全部任务'}</h2>}
      <div className="spacer"/>
      <small className="localLabel">本地预览</small>
      <IconButton icon={Search} label="全局搜索" onClick={()=>open('全局搜索')}/>
      <IconButton icon={dark?Sun:Moon} label={dark?'切换浅色':'切换深色'} onClick={changeTheme}/>
      <button className="primary add" aria-label="新建" onClick={()=>open('新建对话')}><Plus size={17}/> <span>新建对话</span></button>
    </header>
    <div className="studioBody scroll" key={section+view+project}>
      {!home?<div className="allTasks"><h1>{projects[project]||'任务'}</h1><TaskList {...{data,go,project,filter,setFilter}} full/></div>:
        view==='总览'?<Overview {...{data,go,filter,setFilter}}/>:
        view==='看板'?<Board data={data}/>:<Focus {...{data,dispatch}}/>}
    </div>
  </main>;
}
