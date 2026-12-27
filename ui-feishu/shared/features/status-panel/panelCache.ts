import {useEffect,useState,useSyncExternalStore} from 'react';
import {cacheContent} from '../../shared/state/cacheContent';
import {readStorage,writeStorage} from '../../shared/state/storage';
import {openConversationCache} from '../conversations/data/conversationSnapshot';
import {fetchJson} from '../../shared/api/http';
import {observeProjectStream} from '../../shared/api/projectEvents';

type Row={id:string};
type Entry={version:string;revision:string;rows:Row[];meta:{warnings?:string[];today?:string;validUntil?:number}};
type Delta={version:string;signal?:string;order:string[];rows:Row[];meta:Entry['meta']};
const memory=new Map<string,Entry>(),pending=new Map<string,Promise<Entry>>();
const indexes=new Map<string,{versions:Record<string,string>;warnings:string}>(),callbacks=new Set<()=>void>();
const stream=observeProjectStream();
stream.onmessage=e=>{
  if(typeof e.data==='string' && e.data.startsWith('{"type":"topic_updated"')){
    const {threadId,version}=JSON.parse(e.data);const versions={...indexes.get('topics')?.versions,[threadId]:version,'*':threadId+':'+version};
    indexes.set('topics',{versions,warnings:''});for(const cb of callbacks)cb();return;
  }
  if(typeof e.data!=='string'||!e.data.startsWith('{"type":"panel_versions"'))return;
  const msg=JSON.parse(e.data);if(msg.type!=='panel_versions')return;
  indexes.set(msg.section,msg);for(const cb of callbacks)cb();
};
const subscribe=(cb:()=>void)=>{callbacks.add(cb);return ()=>{callbacks.delete(cb);};};
export function usePanelSignal(thread:string,section:string){
  return useSyncExternalStore(subscribe,()=>{const index=indexes.get(section);
    return index?(index.versions[thread]||'-')+':'+index.warnings:'';});
}
const remember=(key:string,value:Entry)=>{
  memory.delete(key);memory.set(key,value);
  if(memory.size>128)memory.delete(memory.keys().next().value!);
};
async function restore(key:string):Promise<Entry|undefined>{
  if(memory.has(key))return memory.get(key);
  try{const db=await openConversationCache();return await new Promise((resolve,reject)=>{
    const req=db.transaction('metadata').objectStore('metadata').get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });}catch{return undefined;}
}
function save(key:string,value:Entry){
  const safe=cacheContent(value);
  remember(key,safe);void openConversationCache().then(db=>{
    db.transaction('metadata','readwrite').objectStore('metadata').put(safe,key);
  }).catch(()=>{});
}
function panelKey(thread:string, conversationId:string, section:string, turn=''){
  if(section==='focusDaily'&&!turn)return 'panel-v1:focusDaily:all';
  return JSON.stringify([section==='topics'?'panel-v3':section==='activity'?'panel-v2':'panel-v1',thread,conversationId,section,turn]);
}

// Warm only local data for the selected conversation. The panel owns network updates.
export function useWarmPanelCache(thread:string, conversationId=''){
  useEffect(()=>{
    if(!thread)return;
    let active=true;
    for(const section of ['topics','activity','tasks','schedules','focusDaily','focusCurrent']){
      const key=section==='focusCurrent'?panelKey(thread,conversationId,'focusDaily','single'):panelKey(thread,conversationId,section);
      if(memory.has(key))continue;
      void restore(key).then(entry=>{
        if(active && entry && !memory.has(key))remember(key,entry);
      });
    }
    return ()=>{active=false;};
  },[thread,conversationId]);
}

export function usePanelRows<T extends Row>(thread:string,section:string,revision:string,turn='',conversationId=''){
  const key=panelKey(thread,conversationId,section,turn);
  const [state,set]=useState(()=>({key,entry:memory.get(key)}));
  const entry=state.key===key?state.entry:memory.get(key);
  // A previously viewed all-conversation day also supplies the current tab while its own read is pending.
  const all=section==='focusDaily' && turn && !entry ? memory.get(panelKey(thread,conversationId,section)) : undefined;
  const rows=entry?.rows ?? all?.rows.filter(row=>(row as Row & {threadId:string}).threadId===thread);
  const [failure,fail]=useState({key,message:''}),[period,refreshPeriod]=useState(0);
  const error=failure.key===key?failure.message:'';
  const daily=section==='focusDaily';
  useEffect(()=>{
    const validUntil=entry?.meta.validUntil;
    if(section!=='topics'||!validUntil||validUntil<=Date.now())return;
    const timer=window.setTimeout(()=>refreshPeriod(value=>value+1),validUntil-Date.now()+1);
    return ()=>window.clearTimeout(timer);
  },[entry?.meta.validUntil,section]);
  useEffect(()=>{let active=true;
    async function read(){
      const cached=memory.get(key)||await restore(key);
      if(!active)return;
      if(cached){set({key,entry:cached});remember(key,cached);}
      fail({key,message:''});
      if(!daily && cached && revision && cached.revision===revision && (section!=='topics'||(cached.meta.validUntil??0)>Date.now()))return;
      const requestKey=JSON.stringify([key,revision]);
      let request=pending.get(requestKey);
      if(!request){
        const params=new URLSearchParams({threadId:thread,conversationId,section,delta:'1'});
        if(daily && turn)params.set('single','1');
        else if(turn)params.set('turnId',turn);
        if(cached)params.set('base',cached.version);
        request=fetchJson<Delta>('/api/session/status-panel?'+params).then(delta=>{
          if(!delta.order || !delta.version)throw Error('活动版本不匹配，请刷新后重试');
          if(cached?.version===delta.version)return {...cached,revision:delta.signal??revision};
          const items=new Map(cached?.rows.map(row=>[row.id,row]));for(const row of delta.rows)items.set(row.id,row);
          if(delta.order.some(id=>!items.has(id)))throw Error('活动更新不完整，请重新同步');
          return {version:delta.version,revision:delta.signal??revision,meta:delta.meta,rows:delta.order.map(id=>items.get(id)!)};
        }).finally(()=>pending.delete(requestKey));
        pending.set(requestKey,request);
      }
      const next=await request;
      if(!active)return;
      if(cached?.version!==next.version||cached.revision!==next.revision)save(key,next);
      set({key,entry:next});
    }
    if(thread)void read().catch(e=>{if(active)fail({key,message:e.message});});return ()=>{active=false;};
  },[key,thread,conversationId,section,turn,revision,period]);
  return {data:rows as T[]|undefined,warnings:entry?.meta.warnings||[],today:entry?.meta.today,error,reload:()=>refreshPeriod(n=>n+1)};
}

// Keep disclosure state independent from changing row content and order.
const expansionKey='negus:panel-disclosures';
const saved=readStorage<[string,boolean][]>(expansionKey,'session');
const expansion = new Map<string, boolean>(Array.isArray(saved)?saved.filter(pair=>Array.isArray(pair)&&typeof pair[0]==='string'&&typeof pair[1]==='boolean'):[]);
export function usePanelExpansion(scope:string, id:string, initial=false) {
  const key=JSON.stringify([scope,id]);
  const [open,set]=useState(()=>expansion.get(key)??initial);
  return [open,(next:boolean)=>{
    if(next===open)return;
    if(expansion.size>=512)expansion.delete(expansion.keys().next().value!);
    expansion.set(key,next);
    writeStorage(expansionKey,[...expansion],'session');
    set(next);
  }] as const;
}
