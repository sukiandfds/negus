import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Archive, Check, ChevronRight, Circle, CircleCheck, MessageCircle, Pin, UsersRound, X} from 'lucide-react';
import {contacts,guide,models,themes} from './data/workspace';
import {Directory,IconButton} from './components/Navigation';
import Chat,{Document,fullGuide,summary} from './components/Chat';
import {Avatar} from './art/Avatars';
import './styles/base.css';
import './styles/directory.css';
import './styles/chat.css';
import './styles/mobile.css';
import './styles/studio.css';
import './styles/adaptive.css';
import {jobs as initialJobs} from './data/jobs';
import {Sidebar,Studio,MobileNav,FileLink} from './components/Studio';
import {Inspector,Finder} from './components/WorkPanels';
import {Brief,Orbit} from './components/Alternatives';
import './styles/alternatives.css';

const route=()=>({'#board':'看板','#focus':'专注','#brief':'今日签阅','#orbit':'团队星图'})[location.hash]||'总览';
const emptyDraft={text:'',files:[]};
const clock=()=>new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
function download(file) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(file);
  a.download=file.name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function App() {
  const [list,setList]=useState(contacts);
  const [current,setCurrent]=useState('notes');
  const [section,setSection]=useState('总览');
  const [view,setView]=useState(route);
  const [project,setProject]=useState(null);
  const [status,setStatus]=useState(1);
  const [jobs,setJobs]=useState(initialJobs);
  const [selected,setSelected]=useState(null);
  const [lastDecision,setLastDecision]=useState(null);
  const [scope,setScope]=useState(null);
  const [column,setColumn]=useState(0);
  const [text,setText]=useState('');
  const [who,setWho]=useState('notes');
  const [returnTo,setReturnTo]=useState(null);
  const chosen=jobs.find(j=>j.id===selected);
  const home=section==='总览'||section==='任务';
  const [appearance,setAppearance]=useState({});
  const theme=appearance[view]||(['看板','团队星图'].includes(view)?'深色':'浅色');
  const setTheme=value=>setAppearance({...appearance,[view]:value});
  const [tab,setTab]=useState('消息');
  const [filter,setFilter]=useState('全部');
  const [source,setSource]=useState('全部');
  const [archive,setArchive]=useState(false);
  const [query,setQuery]=useState('');
  const [collapsed,setCollapsed]=useState({});
  const [panel,open]=useState('');
  const [mobileChat,setMobileChat]=useState(false);
  const [model,setModel]=useState(models[0]);

  const [drafts,setDrafts]=useState({});
  const [history,setHistory]=useState({});
  const [toast,notify]=useState('');
  const [members,setMembers]=useState([]);
  const [border,setBorder]=useState(12);
  const item=list.find(i=>i.id===current);
  const close=()=>open('');
  function back() {
    setMobileChat(false);
    if(returnTo){
      setSection(returnTo.section);
      setProject(returnTo.project);
      setReturnTo(null);
    }
  }
  function switchView(next) {
    setView(next);
    window.history.replaceState(null,'',next==='看板'?'#board':next==='专注'?'#focus':'#home');
  }
  useEffect(()=>{
    const followLink=()=>{go('总览');setView(route())};
    window.addEventListener('hashchange',followLink);
    return ()=>window.removeEventListener('hashchange',followLink);
  },[]);
  useEffect(()=>{document.title='Negus · '+view},[view]);
  function selectProject(id) {
    go('任务');
    setProject(id);
    setStatus(jobs.find(j=>j.project===id)?.state??1);
  }
  function inspect(job) {
    setSelected(job.id);
    open('任务详情');
  }
  function chat(id) {
    const entry=list.find(i=>i.id===id);
    go('消息');
    if(home)setReturnTo({section,project});
    setArchive(!!entry.archived);
    select(entry);
  }
  function dispatch(id,text){
    const last=drafts[id]||emptyDraft;
    setDrafts({...drafts,[id]:{...last,text:[last.text,text].filter(Boolean).join('\n')}});
    chat(id);
    setText('');
    notify('已放入草稿，检查后即可发送');
  }
  function decide(job,decision) {
    const state=decision==='退回补充数据'?1:decision?3:0;
    setLastDecision(decision?job:null);
    setJobs(rows=>rows.map(j=>j.id===job.id?{...j,state,decision,decisionTime:decision?clock():null}:j));
    close();
    notify(decision?'已记录「'+decision+'」':'已撤销，恢复待确认');
  }
  const related=jobs.filter(j=>j.owner===current);
  const data={
    jobs, people:list, person:id=>list.find(p=>p.id===id), files:jobs.filter(j=>j.file),
    inspect, chat, open, scope, setScope, column, setColumn, text, setText, who, setWho,
    read:job=>{setSelected(job.id);open(job.id==='kyoto'?guide.title:job.file)}
  };

  function go(name) {
    setSection(name);close();setProject(null);setReturnTo(null);setMobileChat(false);setQuery('');setFilter('全部');setSource('全部');setArchive(false);setCollapsed({});
  }
  function select(entry) {
    setCurrent(entry.id);setTab('消息');setMobileChat(true);close();
    setList(rows=>rows.map(i=>i.id===entry.id?{...i,unread:0}:i));
  }
  function toggle(id,key) {
    setList(rows=>rows.map(i=>i.id===id?{...i,[key]:!i[key]}:i));close();
  }
  function update(draft) {setDrafts({...drafts,[current]:draft})}
  function send(draft) {
    const time=clock();
    setHistory({...history,[current]:[...history[current]||[],{...draft,time}]});
    const preview=draft.text||draft.files[0].name;
    setList([{...item,original:item.original||item.preview,preview,time},...list.filter(i=>i.id!==current)]);
    update(emptyDraft);
  }
  function create(event) {
    event.preventDefault();
    const name=new FormData(event.currentTarget).get('name').trim();
    if(!name)return;
    const group=panel==='创建群聊';
    const entry={id:String(Date.now()),name,kind:group?'群聊':'单聊',face:group?'group':'logo',time:clock(),preview:'新对话',source:'我',new:true,members:group?members:[]};
    setList([entry,...list]);setMembers([]);go('消息');select(entry);
  }
  async function copy(text) {
    try {await navigator.clipboard.writeText(text);notify('已复制回复')}
    catch {open('复制文本')}
  }
  useEffect(()=>{const t=setTimeout(()=>notify(''),2200);return()=>clearTimeout(t)},[toast]);
  useEffect(()=>{
    const key=e=>{
      if(e.key==='Escape'){if(panel)close();else back()}
      if((e.metaKey||e.ctrlKey)&&e.key==='k'){
        e.preventDefault();open('全局搜索');
      }
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[panel,returnTo]);
  const items=list.filter(i=>{
    if(![i.name,i.preview,i.kind,...(history[i.id]||[]).map(m=>m.text)].join(' ').toLowerCase().includes(query.toLowerCase()))return false;
    if(section==='收藏')return i.saved;

    if(section==='工作伙伴')return i.kind==='员工';
    return !!i.archived===archive&&(filter==='全部'||i.kind===filter)&&(source==='全部'||i.source===source);
  });
  const choices=(options,selected,choose)=>options.map(name=><button key={name} className="option" onClick={()=>{choose(name);close()}}>{name}{name===selected&&<Check size={17}/>}</button>);
  const employees=list.filter(i=>i.kind==='员工');
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)');
    const change=()=>setSystemDark(media.matches);
    media.addEventListener('change',change);
    return ()=>media.removeEventListener('change',change);
  },[]);
  const themeClass=theme==='深色'||(theme==='跟随系统'&&systemDark)?'dark':'light';
  const dark=themeClass==='dark';
  const navigation={section,go,open,data,selectProject,project};
  const Alternative=({'今日签阅':Brief,'团队星图':Orbit})[view];
  const showAlternative=Alternative&&section==='总览';
  const mode=showAlternative?'alternative':home?'overview':'conversation';
  return <div className={['app',themeClass,mode,mobileChat?'chatting':'',view==='专注'?'warm':''].join(' ')}>
    {Alternative&&<div className="prototype" hidden={!showAlternative}><Alternative {...{data,decide}}/></div>}
    {!showAlternative&&<>
    <aside className="mainSide"><Sidebar {...navigation}/></aside>
    <MobileNav {...{section,go}}/>
    {home?<Studio {...{view,switchView,section,go,open,project,data,dispatch,dark}} filter={status} setFilter={setStatus}
       changeTheme={()=>setTheme(dark?'浅色':'深色')}/>:<>
    <Directory {...{section,filter,setFilter,query,setQuery,items,select,current,open,archive,setArchive,source,collapsed,setCollapsed}}/>
    <Chat key={current} {...{item,back,open,toggle,copy,model,update,send,tab,setTab,inspect}}
      jobs={related.filter(j=>j.state!==3||j.decision)}
      draft={drafts[current]||emptyDraft} messages={history[current]||[]} downloadFile={download}/>
    </>}
    </>}
    {panel&&<div className="shade" onClick={e=>{if(e.target===e.currentTarget)close()}}>
      {panel==='功能导航'?<div className="panel drawer"><Sidebar {...navigation} close={close}/></div>:
      <section role="dialog" aria-label={panel} className={'panel '+(panel===guide.title?'reader':panel==='对话详情'||panel==='任务详情'?'details':'popup')}>
        <header><h2>{panel}</h2><IconButton label="关闭" icon={X} onClick={close}/></header>
        {panel==='任务详情'&&<Inspector job={chosen} {...{data,decide}} undo={job=>decide(job,'')}/>}
        {panel==='全局搜索'&&<Finder data={data}/>}
        {panel==='工具与归档'&&<>
          <button className="option" onClick={()=>open('全部文件')}>全部文件</button>
          <button className="option" onClick={()=>{go('消息');setArchive(true)}}>归档消息</button>
          <button className="option" onClick={()=>open('增加边框')}>自制插件 · 增加边框</button>
        </>}
        {panel==='全部文件'&&data.files.map(file=><FileLink key={file.id} file={file} data={data}/>)}
        {chosen?.file&&panel===chosen.file&&<><p>{chosen.detail}</p>
          <button className="option" onClick={()=>download(new File([chosen.detail],chosen.file))}>下载文件</button>
          <button className="option" onClick={()=>chat(chosen.owner)}>来源对话 · {data.person(chosen.owner).name}</button></>}
        {panel===guide.title&&<Document download={()=>download(new File([fullGuide],guide.title+'.md',{type:'text/markdown'}))}/>}
        {panel==='设置'&&<><h4>外观</h4>{choices(themes,theme,setTheme)}<h4>默认模型</h4>
          <button className="option" onClick={()=>open('切换模型')}>{model}<ChevronRight size={16}/></button>
          <p className="note">本地预览 · 示例消息和设置仅在当前页面保留</p></>}
        {panel==='切换模型'&&choices(models,model,setModel)}
        {panel==='筛选来源'&&choices(['全部','我','派工','员工','Codex'],source,setSource)}
        {panel==='会话操作'&&<>
          <button className="option" onClick={()=>toggle(current,'pinned')}><Pin size={17}/>{item.pinned?'取消置顶':'置顶对话'}</button>
          <button className="option" onClick={()=>{toggle(current,'archived');back()}}><Archive size={17}/>{item.archived?'移出归档':'归档对话'}</button>
        </>}
        {panel==='对话详情'&&<><div className="titleBlock"><Avatar face={item.face} size={62}/><h2>{item.name}</h2><small>{item.kind} · {item.source}</small></div>
          {!!item.members?.length&&<p>{item.members.join('、')}</p>}
          <h4>当前模型</h4><button className="option" onClick={()=>open('切换模型')}>{model}<ChevronRight size={16}/></button>
          <h4>关联任务</h4>{related.map(job=><button key={job.id} className="option" onClick={()=>inspect(job)}>{job.state===3?<CircleCheck size={17}/>:<Circle size={17}/>}{job.title}</button>)}
          {!related.length&&<p className="note">暂无关联任务</p>}
          <button className="option" onClick={()=>{setTab('文件');close()}}>对话文件<ChevronRight size={16}/></button></>}
        {['新建对话','创建群聊'].includes(panel)&&<form onSubmit={create}>
          <input autoFocus name="name" placeholder={panel==='创建群聊'?'群聊名称':'对话标题'} maxLength={40} required pattern=".*\S.*"/>
          {panel==='创建群聊'&&employees.map(i=><label key={i.id} className="option"><input type="checkbox" checked={members.includes(i.name)} onChange={e=>setMembers(e.target.checked?[...members,i.name]:members.filter(n=>n!==i.name))}/>{i.name}</label>)}
          <div className="formActions"><button type="button" onClick={()=>open(panel==='新建对话'?'创建群聊':'新建对话')}>{panel==='新建对话'?<><UsersRound size={16}/>创建群聊</>:<><MessageCircle size={16}/>新建对话</>}</button>
          <button className="primary" disabled={panel==='创建群聊'&&!members.length}>创建</button></div>
        </form>}
        {panel==='增加边框'&&<><div style={{padding:border,background:'#f4dfb5'}}><Avatar face="me" size={100}/></div><label>边框宽度 · {border} px<input type="range" min="0" max="40" value={border} onChange={e=>setBorder(Number(e.target.value))}/></label></>}
        {panel==='复制文本'&&<textarea readOnly rows={8} onFocus={e=>e.target.select()} autoFocus value={item.id==='notes'?summary:item.original||item.preview}/>}
      </section>}
    </div>}
    {toast&&<div role="status" className="toast">{toast}{toast.startsWith('已记录')&&lastDecision&&<button onClick={()=>decide(lastDecision,'')}>撤销</button>}</div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
