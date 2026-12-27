import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {readJsonFile,writeJsonFileAtomic} from '../persistence/json-file.mjs';
import {focusStore} from './focus.mjs';
import {addProfileCandidate} from '../settings/profile-service.mjs';
import {localDay, projectTopics, topicHighlights} from './topic-projection.mjs';

const clean=value=>typeof value==='string'?value.trim():'';
const folder=(root,id)=>path.join(root,'runtime','conversation-topics',createHash('sha256').update(id).digest('hex'));
const index=(root,id)=>path.join(folder(root,id),'topics.json');
export async function readStoredTopics(root,id){return readJsonFile(index(root,id),[]);}
export async function readTopics(root,id,now){return projectTopics(await readStoredTopics(root,id),now);}

const topicGuidance = [
  "有新结论、决定或进展就用工具写本轮草稿，能与业务操作合并就同次写。关键进展确认后立即写 confirmed:true，工具完成即同步。无内容跳过。",
  "新话题写 {title,mainline:对话主线,summary:累计摘要}，同轮沿用标题。同话题沿用已有 id，只写变动字段，内容不变只写 {id}。多事项分条写成数组。",
  "只记脱敏要点和实际结果，不抄流水或在聊天复述。可附 stage、requirement（路径和锚点）、dailyCategory（product/longTerm/other）、highlights:{decisions:[],results:[],pending:[]}，只补本地当天新增决定和结果，待办写当前全量，办完填 []。",
  "改动和提交分别追加 actions:[{kind:change或commit,text:说明,ref:文件与函数或提交号}]。",
  "仅遇纠正或愤怒时，把长期规则写入对应项 profileCandidate:{rule:一句祈使句,ref:吐血表编号,anger:布尔值}，画像候选保留到最终草稿，成功轮末处理。",
  "用户要求记住偏好时，写入成功后仅在最终回复保留原意并说明落点「对话详情→话题记录」，失败直说，勿声称已入长期画像。",
].join('');

// Ordinary drafts publish on success. Explicit checkpoints also survive interruption.
export function topicWriter(root,onChange,options={}){
  const focus=focusStore({...options,onChange,file:id=>path.join(folder(root,id),'focus.json'),topics:id=>readStoredTopics(root,id)});
  const turns=new Map(), pending=new Map();
  async function prepare(id, firstHandoff = false){
    await pending.get(id);
    const rows=firstHandoff ? await readTopics(root,id) : [], draft=path.join(folder(root,id),randomUUID()+'.json');
    const [,current]=await Promise.all([
      fs.mkdir(path.dirname(draft),{recursive:true,mode:0o700}),
      focus.context(id).catch(()=>{console.warn('[focus] 目标文件读取失败，跳过本轮背景');}),
    ]);
    const handoff = firstHandoff && { kind:'application', value:JSON.stringify(rows.map(row=>{
      const {id,at,title,stage,summary,requirement,actions,kind,day,category,period,items}=row;
      return {id,at,title,stage,summary,requirement,actions,kind,day,category,period,
        items:items?.map(({sources,...item})=>({...item,sources:sources.map(({id,at,turnId})=>({id,at,turnId}))})),
      };
    })) };
    return {draft,handoff,current,context:{kind:'application',value:JSON.stringify({本轮话题草稿路径:draft,记录要求:topicGuidance})},
      recall:{kind:'application',value:JSON.stringify({已有话题路径:index(root,id),查找要求:'续谈已知 id 直接复用，缺信息时只查所需条目。'})}};
  }
  function bind(id,turn,draft){if(turn)turns.set(JSON.stringify([id,turn]),draft);}
  function save(id,turn,status,live=false){
    const key=JSON.stringify([id,turn]),draft=turns.get(key);
    if(!draft)return;
    if(!live)turns.delete(key);
    const job=Promise.resolve(pending.get(id)).then(async()=>{
      const confirmedOnly=live || status!=='completed';
      const data=await readJsonFile(draft,null);
      if(!data)return;
      const rows=await readStoredTopics(root,id), updates=[], candidates=[], at=new Date().toISOString(), day=localDay(at);
      for(const item of Array.isArray(data)?data:[data]){
        if(confirmedOnly && item?.confirmed!==true)continue;
        const previous=item.id ? rows.find(row=>row.id===item.id && row.kind!=='daily') :
          rows.find(row=>row.turnIds?.includes(turn) && row.title===item.title);
        if(item.id && !previous)throw Error('更新的话题不存在');
        const {title=previous?.title,summary=previous?.summary,mainline=previous?.mainline}=item;
        if(![title,summary,mainline].every(s=>typeof s==='string'&&s.trim()))throw Error('话题缺少标题、摘要或主线');
        const key=previous?.id || (!updates.length && !rows.some(row=>row.id===turn)?turn:randomUUID());
        const candidate=item.profileCandidate;
        if(!confirmedOnly && candidate && typeof candidate.rule==='string' && candidate.rule.trim())
          candidates.push({rule:candidate.rule.trim(),ref:typeof candidate.ref==='string'?candidate.ref:'',anger:candidate.anger===true,topicId:key,turnId:turn});
        const stage=clean(item.stage)||previous?.stage, requirement=clean(item.requirement)||previous?.requirement;
        const history=[...(previous?.history||[])];
        if(previous && localDay(previous.at)!==day && previous.summary){
          const snapshot={day:localDay(previous.at),title:previous.title,summary:previous.summary,mainline:previous.mainline,
            ...(previous.stage?{stage:previous.stage}:{}),...(previous.requirement?{requirement:previous.requirement}:{}),
            ...(previous.actions?{actions:previous.actions}:{}),
            ...(previous.highlights?{highlights:previous.highlights}:{}),
            ...(previous.dailyCategory?{dailyCategory:previous.dailyCategory}:{}),
            ...(previous.turnId?{turnId:previous.turnId}:{}),...(previous.dailyTurnIds && {dailyTurnIds:previous.dailyTurnIds}),at:previous.at};
          if(!history.some(entry=>entry.at===snapshot.at))history.push(snapshot);
        }
        const actions=[...(previous?.actions||[])];
        for(const action of Array.isArray(item.actions)?item.actions:[]){
          const text=clean(action?.text), ref=clean(action?.ref), kind=action?.kind;
          if(!['change','commit'].includes(kind)||!text||!ref)continue;
          if(!actions.some(a=>a.kind===kind && a.ref===ref && (kind==='commit'||(a.text===text && a.turn===turn))))
            actions.push({kind,text,ref,turn,at});
        }
        const sameDay=previous && localDay(previous.at)===day;
        const highlights=topicHighlights(item.highlights,sameDay?previous.highlights:undefined);
        const category=clean(item.dailyCategory)||clean(item.category)||previous?.dailyCategory;
        const row={id:key,title,summary,mainline,turnId:turn,dailyTurnIds:[...new Set([...(sameDay?(previous.dailyTurnIds||[previous.turnId].filter(Boolean)):[]),turn])],...(highlights && {highlights}),turnIds:[...new Set([...(previous?.turnIds || (previous?[previous.id]:[])),turn])],
          ...(stage && {stage}),...(requirement && {requirement}),...(actions.length && {actions}),
          ...(category && {dailyCategory:category})};
        if(history.length)row.history=history;
        if(previous && JSON.stringify({...previous,at:null})===JSON.stringify({...row,at:null}))continue;
        if(updates.some(row=>row.id===key))throw Error('同一话题重复更新');
        updates.push({...row,at});
      }
      if(updates.length){
        const stored=[...updates,...rows.filter(row=>!updates.some(update=>update.id===row.id))];
        await writeJsonFileAtomic(index(root,id),stored,{mode:0o600});
        focus.invalidate(id);
        onChange?.(id,at);
      }
      // Profile candidates are an increment on top of the published topics:
      // handling one must never fail or roll back the topic publish itself.
      for(const candidate of candidates){
        try{await addProfileCandidate(root,candidate);}
        catch(e){console.warn('[status-panel] 画像候选未处理:',e.message);}
      }
      if(!live)await fs.rm(draft,{force:true});
    }).catch(e=>console.warn('[status-panel] 话题记录未保存:',e.message));
    pending.set(id,job);void job.finally(()=>{if(pending.get(id)===job)pending.delete(id);});
    return job;
  }
  async function put(id,turn,item) {
    const key=JSON.stringify([id,turn]);
    const draft=turns.get(key);
    if (!draft) throw Object.assign(Error('该轮次已结束或没有话题草稿'),{statusCode:409,publicWorkError:true});
    await writeJsonFileAtomic(draft,item,{mode:0o600});
    if (turns.get(key)!==draft) {
      await fs.rm(draft,{force:true});
      throw Object.assign(Error('写入期间轮次已结束'),{statusCode:409,publicWorkError:true});
    }
  }
  return {focus,prepare,bind,put,abandon:draft=>fs.rm(draft,{force:true}).catch(()=>{}),finish:save,checkpoint:(id,turn)=>save(id,turn,null,true)};
}

// Call from the direct conversation's protocol stream, with its public id.
export function updateTopicFromEvent(topics, id, method, params) {
  if (!id) return;
  if (method === 'item/completed' && ['commandExecution','mcpToolCall','fileChange','dynamicToolCall'].includes(params.item?.type))
    return topics.checkpoint(id, params.turnId || params.item?.turnId);
  if (method === 'turn/completed') return topics.finish(id, params.turn?.id || params.turnId, params.turn?.status || 'completed');
}
