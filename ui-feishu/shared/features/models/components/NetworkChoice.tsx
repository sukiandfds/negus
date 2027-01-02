import {useEffect,useState} from 'react';
import {postJson} from '../../../shared/api/http';
type Mode='direct'|'proxy';
type State={mode:Mode;last:null|{mode:Mode;ok:boolean;source:string;at:number}};
const names={direct:'直连',proxy:'系统代理'};
export function NetworkChoice({id}:{id:string}){
 const [data,setData]=useState<State>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const request=(mode?:Mode)=>postJson<State>('/api/model-channels',{action:'network',modelProviderId:id,mode});
 useEffect(()=>{
   let live=true;
   const read=()=>request().then(value=>{if(live){setData(value);setError('')}}).catch(e=>{if(live)setError(e.message)});
   void read();
   window.addEventListener('negus-channels-updated',read);
   window.addEventListener('provider-network',read);
   return ()=>{live=false;window.removeEventListener("negus-channels-updated",read);window.removeEventListener('provider-network',read)};
 },[id]);
 async function save(mode:Mode){
   setBusy(true);setError('');
   try{setData(await request(mode));window.dispatchEvent(new Event('provider-network'))}
   catch(e){setError(e instanceof Error?e.message:'保存失败，请重试')}
   finally{setBusy(false)}
 }
 const last=data?.last;
 return <div style={{display:'grid',gap:4}}>
   <label>连接方式<select aria-label="连接方式" disabled={busy||!data} value={data?.mode||''} onChange={e=>void save(e.target.value as Mode)}>
    {!data && <option value="">读取中</option>}
    <option value="direct">直连</option><option value="proxy">系统代理</option>
   </select></label>
   <small role="status">{error|| (busy?'保存中…':last?
    [last.source,names[last.mode],last.ok?'已连接':'请求失败',new Date(last.at).toLocaleTimeString()].join(' · '):'切换即保存 · 待验证')}</small>
 </div>
}
