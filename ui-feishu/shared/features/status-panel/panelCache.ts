import type {DirectoryProject} from '../project-directory/model/types';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {cacheContent} from '../../shared/state/cacheContent';
import {readStorage,writeStorage} from '../../shared/state/storage';
import {openConversationCache} from '../conversations/data/conversationSnapshot';
import {fetchJson} from '../../shared/api/http';
import {observeProjectStream} from '../../shared/api/projectEvents';

type Row={id:string};
type Entry={version:string;rows:Row[];meta:{warnings?:string[];today?:string;validUntil?:number}};
type Delta={version:string;order:string[];rows:Row[];meta:Entry['meta']};
const listeners=new Set<()=>void>();
const subscribeRows=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};};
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
  for(const notify of listeners)notify();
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

// A prefetch and a click share the same restore and network request, even across unmounts.
function check(thread:string,conversationId:string,section:string,turn=''):Promise<Entry>{
  const key=panelKey(thread,conversationId,section,turn);
  const existing=pending.get(key);
  if(existing)return existing;
  async function read(){
    const cached=await restore(key);
    if(cached&&!memory.has(key))remember(key,cached);
    const params=new URLSearchParams({threadId:thread,conversationId,section,delta:'1'});
    if(section==='focusDaily' && turn)params.set('single','1');
    else if(turn)params.set('turnId',turn);
    if(cached)params.set('base',cached.version);
    const delta=await fetchJson<Delta>('/api/session/status-panel?'+params);
    if(!delta.order || !delta.version)throw Error('活动版本不匹配，请刷新后重试');
    if(cached?.version===delta.version)return cached;
    const items=new Map(cached?.rows.map(row=>[row.id,row]));
    for(const row of delta.rows)items.set(row.id,row);
    if(delta.order.some(id=>!items.has(id)))throw Error('活动更新不完整，请重新同步');
    const next={version:delta.version,meta:delta.meta,rows:delta.order.map(id=>items.get(id)!)};
    save(key,next);
    return next;
  }
  const request=read().finally(()=>pending.delete(key));
  pending.set(key,request);
  return request;
}

// The global projection needs one accessible foreground binding, never a per-row fan-out.
export function useWarmDaily(projects:DirectoryProject[]){
  const started=useRef(false);
  useEffect(()=>{
    if(started.current)return;
    for(const project of projects){
      const row=project.conversations?.find(item=>item.threadId && !item.pendingOpen && !item.archived &&
        !item.nativeSubagent && !item.parentThreadId && (!item.role||item.role==='standard'||item.role==='main') &&
        !/^(task|handoff)-/.test(item.conversationId||''));
      if(!row?.threadId)continue;
      started.current=true;
      const binding=row.role==='main'?row.conversationId||project.mainConversationId:'';
      void check(row.threadId,binding||'','focusDaily').catch(()=>{started.current=false;});
      return;
    }
  },[projects]);
}

export function useWarmPanelCache(thread:string,conversationId='',focus=false){
  useEffect(()=>{
    if(!thread)return;
    for(const section of ['topics','activity','tasks','schedules']){
      void check(thread,conversationId,section).catch(()=>{});
    }
  },[thread,conversationId]);
  useEffect(()=>{
    if(thread&&focus)void check(thread,conversationId,'focusDaily','single').catch(()=>{});
  },[thread,conversationId,focus]);
}

export function usePanelRows<T extends Row>(thread:string,section:string,revision:string,turn='',conversationId=''){
  const key=panelKey(thread,conversationId,section,turn);
  const entry=useSyncExternalStore(subscribeRows,()=>memory.get(key));
  // A previously viewed all-conversation day also supplies the current tab while its own read is pending.
  const all=useSyncExternalStore(subscribeRows,()=>section==='focusDaily' && turn && !entry ? memory.get(panelKey(thread,conversationId,section)) : undefined);
  const rows=entry?.rows ?? all?.rows.filter(row=>{
    const day=row as Row & {threadId:string;conversationId?:string};
    return day.threadId===thread && (day.conversationId||'')===conversationId;
  });
  const [failure,fail]=useState({key,message:''}),[period,refreshPeriod]=useState(0);
  const error=failure.key===key?failure.message:'';
  const previous=useRef({key,revision});
  useEffect(()=>{
    const validUntil=entry?.meta.validUntil;
    if(section!=='topics'||!validUntil||validUntil<=Date.now())return;
    const timer=window.setTimeout(()=>refreshPeriod(value=>value+1),validUntil-Date.now()+1);
    return ()=>window.clearTimeout(timer);
  },[entry?.meta.validUntil,section]);
  useEffect(()=>{
    if(!thread)return;
    let active=true;
    const changed=previous.current.key===key&&previous.current.revision!==revision;
    previous.current={key,revision};
    async function read(){
      // A stream update arriving after a read began needs a fresh base after it settles.
      if(changed && pending.has(key))await pending.get(key)?.catch(()=>{});
      if(!active)return;
      await check(thread,conversationId,section,turn);
      if(active)fail(old=>old.message?{key,message:''}:old);
    }
    void read().catch(e=>{if(active)fail({key,message:e.message});});
    return ()=>{active=false;};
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
