import {useEffect,useRef,useState} from 'react';
import {ArrowLeft, ArrowUp, ArrowUpRight, CheckCheck, ChevronDown, Copy, Download, Ellipsis, FileText, ImagePlus, PanelRight, Paperclip, Search, Star, X, Zap} from 'lucide-react';
import {guide} from '../data/workspace';
import {Avatar} from '../art/Avatars';
import Kyoto from '../art/Kyoto';
import {IconButton} from './Navigation';

export function GuideCard({open}) {
  return <button className="guide" onClick={()=>open(guide.title)}>
    <div className="cover">
      <Kyoto/>
      <div><small>KYOTO &nbsp; / &nbsp; 02 DAYS</small><strong>{guide.title}</strong></div>
    </div>
    <div className="filebar"><FileText size={18}/><b>{guide.title}.md</b><small>Markdown</small><ArrowUpRight size={18}/></div>
  </button>;
}
export const summary = [guide.intro,...guide.routes.map(([title,route],i)=>'Day '+(i+1)+' · '+title+'：'+route)].join('\n');
export const fullGuide = '# '+guide.title+'\n\n'+guide.intro+'\n\n'+guide.routes.map(([name,route,text],i)=>'## Day '+(i+1)+' · '+name+'\n\n'+route+'\n\n'+text).join('\n\n')+'\n\n'+guide.tip;
export function Document({download}) {
  return <article className="document">
    <Kyoto/><p>{guide.intro}</p>
    {guide.routes.map(([name,route,text],i)=><section key={name}><h3>Day {i+1} · {name}</h3><b>{route}</b><p>{text}</p></section>)}
    <p>{guide.tip}</p><button className="primary" onClick={download}><Download size={16}/>下载 Markdown</button>
  </article>;
}

function Reply({item,open,toggle,copy}) {
  const isGuide=item.id==='notes';
  return <div className="reply">
    <Avatar face={item.face} size={36}/>
    <div className="replyBody">
      <div className="byline"><b>{item.name}</b><time>{item.time}</time></div>
      {isGuide?<><p>{guide.intro}</p>
        <GuideCard open={open}/>
        <div className="routes">
          {guide.routes.map(([name,route],i)=><button key={name} onClick={()=>open(guide.title)}>
            <span>Day {i+1}</span><b>{name}</b><span>{route}</span></button>)}
        </div>
      </>:<p>{item.original||item.preview}</p>}
      <div className="actions">
        <IconButton size={16} icon={Copy} label="复制回复" onClick={()=>copy(isGuide?summary:item.original||item.preview)}/>
        <IconButton size={16} icon={Star} label={item.saved?'取消收藏':'收藏回复'} aria-pressed={!!item.saved} onClick={()=>toggle(item.id,'saved')}/>
        <IconButton size={17} icon={Ellipsis} label="更多操作" onClick={()=>open('会话操作')}/>
      </div>
    </div>
  </div>;
}

function Composer({item,model,open,send,draft,update}) {
  const input=useRef(null);
  function submit(){
    if(!draft.text.trim()&&!draft.files.length)return;
    send(draft);input.current.focus();
  }
  return <div className="composer">
    {draft.files.length>0&&<div className="files">{draft.files.map((file,i)=><span key={i}>{file.name}<IconButton label="移除" size={14} icon={X} onClick={()=>update({...draft,files:draft.files.filter((_,n)=>n!==i)})}/></span>)}</div>}
    <textarea rows={2} ref={input} value={draft.text} onChange={e=>update({...draft,text:e.target.value})}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.innerWidth>760){e.preventDefault();submit()}}}
      placeholder={'发消息给'+item.name+'…'} aria-label="消息内容"/>
    <div className="toolbar">
      {[['添加附件',Paperclip,''],['添加图片',ImagePlus,'image/*']].map(([label,Icon,accept])=><label className="icon" title={label} key={label}>
        <Icon size={19}/><input type="file" multiple accept={accept} aria-label={label}
          onChange={e=>{update({...draft,files:[...draft.files,...e.target.files]});e.target.value=''}}/></label>)}
      <i/><button className="model" onClick={()=>open('切换模型')}><Zap size={15}/>{model}<ChevronDown size={14}/></button>
      <div className="spacer"/>
      <button className="send" aria-label="发送" disabled={!draft.text.trim()&&!draft.files.length} onClick={submit}><ArrowUp size={20} strokeWidth={2.3}/></button>
    </div>
  </div>;
}

export default function Chat({item,jobs,inspect,back,open,toggle,copy,model,draft,update,send,tab,setTab,messages,downloadFile}) {
  const stream=useRef(null);
  const [query,setQuery]=useState(null);
  const isGuide=item.id==='notes';
  const prompt=isGuide?guide.prompt:item.prompt;
  const matches=text=>!query||text?.toLowerCase().includes(query.toLowerCase());
  const visibleMessages=messages.filter(m=>matches(m.text+' '+m.files.map(f=>f.name).join(' ')));
  const showReply=!item.new&&matches(isGuide?guide.title+summary:item.original||item.preview);
  const showPrompt=prompt&&matches(prompt);
  const files=messages.flatMap(m=>m.files);
  useEffect(()=>{if(messages.length&&stream.current)stream.current.scrollTop=stream.current.scrollHeight},[messages.length,tab]);
  return <main className="workspace">
    <header className="chatHeader">
      <IconButton className="icon back" label="返回" icon={ArrowLeft} onClick={back}/>
      <button className="identity" onClick={()=>open('对话详情')}><Avatar face={item.face} size={39}/><div><h2>{item.name}</h2><small>{item.kind==='员工'?'工作伙伴':item.kind} · {item.kind==='员工'?'主对话':item.source}</small></div></button>
      <nav>{['消息','文件'].map(name=><button key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}{name==='文件'&&files.length+Number(isGuide)>0&&<small>{files.length+Number(isGuide)}</small>}</button>)}</nav>
      <div className="spacer"/>
      <IconButton icon={Search} label="查找消息" onClick={()=>{setTab('消息');setQuery(query===null?'':null)}}/>
      <IconButton icon={PanelRight} label="对话详情" onClick={()=>open('对话详情')}/>
      <IconButton icon={Ellipsis} label="会话操作" onClick={()=>open('会话操作')}/>
    </header>
    {query!==null&&tab==='消息'&&<label className="search inChat"><Search size={16}/><input autoFocus placeholder="查找当前对话" value={query} onChange={e=>setQuery(e.target.value)}/><IconButton label="关闭查找" icon={X} onClick={()=>setQuery(null)}/></label>}
    {tab==='文件'?<div className="scroll fileList"><h2>对话文件</h2>
      {isGuide&&<GuideCard open={open}/>}
      {files.map((file,i)=><button className="option" key={i} onClick={()=>downloadFile(file)}><FileText size={18}/>{file.name}<Download size={16}/></button>)}
      {!isGuide&&!files.length&&<p className="empty">对话里的附件会显示在这里</p>}
    </div>:<>
      <div className="scroll stream" ref={stream}><div className="reading">
        <div className="date">{item.time.includes(':')?'今天':item.time}</div>
        {showPrompt&&<div className="mine"><div><p>{prompt}</p><time>{isGuide?'14:30':item.time} <CheckCheck size={14}/></time></div><Avatar face="me" size={36}/></div>}
        {showReply&&<Reply {...{item,open,toggle,copy}}/>}
        {!query&&jobs.map(job=><button key={job.id} className="linkedJob" onClick={()=>inspect(job)}>
          <span>{job.decision?job.decisionTime+' 已选择 · '+job.decision:job.state===0?'等我确认':job.state===1?'进行中':'已暂停'}</span>
          {job.title}<ArrowUpRight size={16}/>
        </button>)}
        {visibleMessages.map((m,i)=><div className="mine" key={i}><div><p>{m.text}
          {m.files.map((f,n)=><button className="attachment" key={n} onClick={()=>downloadFile(f)}><Paperclip size={14}/>{f.name}</button>)}</p>
          <time>{m.time} · 本地预览</time></div><Avatar face="me" size={36}/></div>)}
        {!showPrompt&&!showReply&&!visibleMessages.length&&<p className="empty">{query?'没有匹配的消息':'开始一段新对话'}</p>}
      </div></div>
      <Composer {...{item,model,open,draft,update,send}}/>
    </>}
  </main>;
}
