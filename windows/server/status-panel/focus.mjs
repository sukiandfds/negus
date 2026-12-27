import {goalFields} from './focus-fields.mjs';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {readJsonFile,writeJsonFileAtomic} from '../persistence/json-file.mjs';
import {localDay} from './topic-projection.mjs';
import {isInternalTaskResult} from '../conversations/content-preview.mjs';
import {isRestartContinuation} from '../conversations/message-identity.mjs';

const line=z.string().trim().min(1).max(240);
const detail=z.string().trim().max(1200);
export const focusGoalSchema=z.strictObject({
  title:line.regex(/^[^\r\n]+$/),constraints:z.string().trim().max(9600).default(''),
});

function visibleGoal(fields){
  const {id,ended,source,at,actor}=fields;
  return {id,ended,source,at,actor,...goalFields(fields)};
}
const action=z.enum(['create','edit','switch','end','resume']);
export const changeSchema=z.strictObject({action,revision:z.number().int().nonnegative(),id:line.optional(),goal:focusGoalSchema.optional()});
const err=(message,statusCode=400)=>Object.assign(Error(message),{statusCode,publicWorkError:true});
export const isForeground=row=>Boolean(row?.threadId && !row.archived && !row.nativeSubagent && !row.parentThreadId
  && !/^(task|handoff)-/.test(row.conversationId||'') && (!row.role||['standard','main'].includes(row.role)));

export const projectFocusRows=project=>(project.conversations||[]).filter(isForeground).map(row=>row.role==='main'
  ? {...row,agentId:project.employeeId,conversationId:row.conversationId||project.mainConversationId}
  : row);

function sameGoal(current,goal){
  if(!current||!goal)return false;
  const fields=goalFields(current);
  return fields.title===goal.title&&fields.constraints===goal.constraints;
}

function applyGoal(state,op,at,actor,source=''){
  const {action,id,goal}=op;
  if(action==='create'&&id)throw err('新建目标时请省略已有目标编号');
  const found=state.goals.find(g=>g.id===id);
  if(action!=='create'&&!found)throw err('请选择本对话已有的目标',404);
  if((action==='create'||action==='edit')!==Boolean(goal))throw err('请检查目标内容与操作类型');
  if(found?.ended&&action==='switch')throw err('请先恢复已结束的目标',409);
  if(action==='edit'&&sameGoal(found,goal))return false;
  const next=found||{id:randomUUID(),ended:false,source};
  if(found&&localDay(found.at)!==localDay(at))state.history.push({...found});
  if(goal)Object.assign(next,goal);
  if(source&&action==='edit'&&source!==next.source)next.source=[next.source,source].filter(Boolean).join('\n').slice(-32000);
  if(action==='end'||action==='resume')next.ended=action==='end';
  Object.assign(next,{at,actor});
  state.goals=[next,...state.goals.filter(g=>g.id!==next.id)];
  if(action==='end'&&state.currentId===id)state.currentId='';
  if(['switch','resume','create'].includes(action))state.currentId=next.id;
  return true;
}

const view=({threadId,revision,currentId,goals,items})=>({threadId,revision,currentId,goals:goals.map(visibleGoal),items});
const initial=threadId=>({threadId,revision:0,currentId:'',goals:[],history:[],items:[],recent:[]});

// Only durable writes are serialized. A model request never holds the user's edit lock.
export function focusStore({file,topics,onChange,infer,usage,eligible=()=>true}){
  const writes=new Map(),jobs=new Map(),manual=new Map(),cache=new Map();
  function invalidate(id){cache.delete(id)}
  const load=id=>readJsonFile(file(id),initial(id));
  const read=async id=>view(await load(id));
  function serial(map,id,run){
    const task=(map.get(id)||Promise.resolve()).then(run,run);
    map.set(id,task);
    const release=()=>{if(map.get(id)===task)map.delete(id)};
    task.then(release,release);
    return task;
  }
  function write(id,revision,update){
    return serial(writes,id,async()=>{
      const state=await load(id);
      if(revision!==undefined&&state.revision!==revision)throw err('目标已更新，请按最新内容操作',409);
      const at=new Date().toISOString();
      // A side conversation can update the daily record without invalidating a goal editor.
      const itemCount=state.items.length;
      const changed=update(state,at);
      if(changed)state.revision++;
      await writeJsonFileAtomic(file(id),state,{mode:0o600,space:0});
      if(changed||state.items.length!==itemCount){invalidate(id);onChange?.(id,at)}
      return view(state);
    });
  }
  async function change(id,body,actor){
    const op=changeSchema.safeParse(body);
    if(!op.success){
      const issue=op.error.issues[0];
      const field=issue.path[1];
      if(issue.code==='too_big'&&field)throw err(`${field==='title'?'目标':'关键限制'}最多 ${issue.maximum} 字，请精简后保存。`);
      throw err('请填写一句具体目标，检查关键限制和版本后再保存');
    }
    const result=await write(id,op.data.revision,(state,at)=>{
      delete state.error;
      return applyGoal(state,op.data,at,actor);
    });
    if(jobs.has(id))manual.set(id,Symbol());
    return result;
  }
  async function context(id){
    const {goals,currentId,revision}=await load(id);
    if(!revision)return;
    const goal=goals.find(g=>g.id===currentId);
    const fields=goal&&goalFields(goal);
    const value=fields?{当前目标:fields.title,关键限制:fields.constraints,
      使用说明:'只用于保持主线，不授权执行。手段自选，插话不改变主线，以用户最新明确纠正为准。'}:{当前目标:null};
    return {kind:'application',value:JSON.stringify(value)};
  }

  async function organize(id,part,version){
    const prior=await load(id),message=part.text.trim();
    const key=part.queueSubmissionId||part.submissionId;
    if(prior.recent.some(r=>r.key===key))return;
    const actor={id:'negus:focus',name:'目标整理助手'};
    const finish=usage?.start({source:'assistant',actor:actor.id,feature:'focus_infer',scope:id,requestId:key});
    try{
      const {goals,currentId,recent}=prior;
      const result=await infer({message,goals:goals.map(visibleGoal),currentId,recent:recent.map(r=>r.text)});
      // A correction also supersedes older messages still waiting behind this one.
      // Preserve independent follow-ups without letting an old reply replace the goal.
      await write(id,undefined,(state,at)=>{
        const stale=manual.get(id)!==version||state.revision!==prior.revision;
        if(stale&&!result.items?.length)throw err('已按最新修改保留目标',409);
        const current=goals.find(g=>g.id===currentId);
        let changed=false;
        if(!stale&&result.action!=='keep'&&!sameGoal(current,result.goal)){
          const action=result.action==='update'?'edit':result.action;
          // Reuse an existing identity even when inference calls a repeated title new.
          const priorGoal=action==='create' && state.goals.find(g=>!g.ended && goalFields(g).title===result.goal.title);
          if(priorGoal){
            if(priorGoal.id!==currentId)changed=applyGoal(state,{action:'switch',id:priorGoal.id},at,actor);
          }else{
            const target=action==='create'?undefined:result.id||currentId;
            changed=applyGoal(state,{action,id:target,goal:result.goal},at,actor,message);
          }
        }
        for(const item of result.items||[]){
          const text=detail.parse(item.text);
          if(!text||!['future','idea','other'].includes(item.kind)||state.items.some(r=>r.kind===item.kind&&r.text===text))continue;
          state.items.unshift({id:randomUUID(),kind:item.kind,text,source:message,at,actor});
        }
        state.recent=[...recent,{key,text:message.slice(0,800)}].slice(-4);
        delete state.error;
        return changed;
      });
      finish?.('completed');
    }catch(error){
      if(error.statusCode===409){finish?.('superseded');return}
      finish?.('failed');
      // Automatic failures are usage events, not edits to the user’s goal.
    }
  }
  function submitted(id,parts){
    if(!infer)return;
    for(const part of parts){
      if(!part.text?.trim()||!part.submissionId||part.authorId||part.displaySourceAgentId||part.submissionId.startsWith('muse-')
        ||isRestartContinuation(part)||isInternalTaskResult(part.text))continue;
      const version=manual.get(id);
      void serial(jobs,id,()=>eligible(id)&&organize(id,part,version))
        .catch(error=>console.warn('[focus]',error.code||error.statusCode||'write_failed'))
        .finally(()=>{if(!jobs.has(id))manual.delete(id)});

    }
  }
  async function daily(entries){
    const rows=[];
    const allowed=[...new Map(entries.filter(isForeground).map(row=>[row.threadId,row])).values()];
    for(let i=0;i<allowed.length;i+=16)await Promise.all(allowed.slice(i,i+16).map(async({threadId,conversationId='',title,agentId})=>{
      // Cache only this thread's projection. Never cache a caller's access scope.
      const existing=cache.get(threadId);
      if(existing){for(const day of existing)rows.push({...day,conversationId,title,agentId});return}
      const [state,records]=await Promise.all([load(threadId),topics(threadId)]);
      const days=new Map();
      function append(field,item){
        const day=localDay(item.at);
        if(!day)return;
        if(!days.has(day))days.set(day,{threadId,conversationId,title,agentId,day,goals:[],items:[],topics:[],at:item.at});
        const row=days.get(day);
        row[field].push(item);
        if(item.at>row.at)row.at=item.at;
      }
      for(const g of [...state.goals,...state.history])append('goals',visibleGoal(g));
      for(const item of state.items)append('items',item);
      for(const topic of records){
        const seen=new Set();
        for(const {at,title,summary} of [topic,...(topic.history||[])]){
          const day=localDay(at);
          if(title&&!seen.has(day))append('topics',{id:topic.id,at,title,summary:summary||''});
          seen.add(day);
        }
      }
      if(cache.size>=512)cache.delete(cache.keys().next().value);
      cache.set(threadId,[...days.values()]);
      rows.push(...days.values());
    }));
    return {rows:rows.sort((a,b)=>b.at.localeCompare(a.at)||a.threadId.localeCompare(b.threadId))};
  }
  return {read,change,context,submitted,daily,invalidate};
}
