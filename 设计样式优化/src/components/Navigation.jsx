import {Archive, ChevronDown, ChevronRight, ListFilter, Pin, Plus, Search} from 'lucide-react';
import {Avatar} from '../art/Avatars';

export function IconButton({icon:Icon,label,size=19,...props}) {
  return <button className="icon" title={label} aria-label={label} {...props}><Icon size={size}/></button>;
}

export function Directory({section,filter,setFilter,query,setQuery,items,select,current,open,archive,setArchive,source,collapsed,setCollapsed}) {
  const groups = section==='消息'&&!archive&&!query&&filter==='全部'?
    [['置顶',items.filter(i=>i.pinned)],['最近消息',items.filter(i=>!i.pinned)]]:[['',items]];
  return <aside className="directory">
    <header>
      <button className="mobileProfile" aria-label="打开功能菜单" onClick={()=>open('功能导航')}><Avatar face="me" size={34} active/></button>
      <h1>{section}</h1>
      <div className="spacer"/>
      <IconButton label="新建对话" icon={Plus} size={21} onClick={()=>open('新建对话')}/>
    </header>
    <label className="search"><Search size={17}/><input type="search" id="directory-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索消息、工作伙伴"/></label>
    {section==='消息'&&<nav className="filters">
      {['全部','员工','项目','后台'].map(f=><button key={f} aria-pressed={!archive&&filter===f} onClick={()=>{setArchive(false);setFilter(f)}}>{f}</button>)}
      <div className="spacer"/>
      <IconButton label="筛选来源" size={17} icon={ListFilter} aria-pressed={source!=='全部'} onClick={()=>open('筛选来源')}/>
      <IconButton label="归档消息" size={16} icon={Archive} aria-pressed={archive} onClick={()=>setArchive(!archive)}/>
    </nav>}
    <div className="scroll contacts">
      {archive&&<h4>归档消息</h4>}
      {groups.map(([label,rows])=>rows.length>0&&<section key={label}>
        {label&&<button className="sectionName" aria-expanded={!collapsed[label]} onClick={()=>setCollapsed({...collapsed,[label]:!collapsed[label]})}>
          {collapsed[label]?<ChevronRight size={14}/>:<ChevronDown size={14}/>}{label}</button>}
        {!collapsed[label]&&rows.map(item=><button key={item.id} className="row" aria-current={current===item.id} onClick={()=>select(item)}>
          <Avatar face={item.face} size={44} active={item.resident}/>
          <span className="rowText">
            <span className="line"><b>{item.name}</b>
              {item.kind!=='员工'&&<small className={'tag kind'+item.kind}>{item.kind}</small>}
              {item.pinned&&<Pin size={12}/>}<time>{item.time}</time></span>
            <span className="line"><span className="snippet">{item.source==='派工'||item.source==='Codex'?item.source+' · ':''}{item.preview}</span>
              {item.unread>0&&<em>{item.unread}</em>}</span>
          </span>
        </button>)}
      </section>)}
      {!items.length&&<p className="empty">{query?'没有匹配的内容':section==='收藏'?'在消息下方点星标即可收藏':'这里暂时没有消息'}</p>}
    </div>
    <footer><span className="dot"/>本地预览<span className="spacer"/>{items.length} 个{section==='消息'?'会话':section}</footer>
  </aside>;
}
