import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {readJsonFile,writeJsonFileAtomic} from '../persistence/json-file.mjs';
import {addProfileCandidate} from '../settings/profile-service.mjs';
import {localDay, projectTopics, topicHighlights} from './topic-projection.mjs';

const clean=value=>typeof value==='string'?value.trim():'';
const folder=(root,id)=>path.join(root,'runtime','conversation-topics',createHash('sha256').update(id).digest('hex'));
const index=(root,id)=>path.join(folder(root,id),'topics.json');
export async function readStoredTopics(root,id){return readJsonFile(index(root,id),[]);}
export async function readTopics(root,id,now){return projectTopics(await readStoredTopics(root,id),now);}

const topicGuidance = [
  "有新结论、决定或进展时，及时用工具把总结写到本轮草稿路径；这是对话记录的一部分，无需用户另行要求。",
  "无有用内容就跳过；回到旧话题即使摘要不变也写原 id。",
  "已确认的关键进展立即写入并标记 confirmed:true，工具完成后同步，勿等待轮末。",
  "每个独立事项分别记录助手总结，即使在同一轮提出。",
  "单项用 {id,title,mainline,summary}，多项用这些对象组成的 JSON 数组。",
  "同话题沿用已有 id 并更新累计摘要，新话题留空 id；mainline 写整段对话的主线。",
  "可附 stage（阶段）、requirement（需求条目路径及锚点）和 dailyCategory（product、longTerm 或 other）；讨论、查表和测试合入 summary，只写关键操作和实际结果，不抄命令、步骤流水或完整输出。",
  "可附 highlights:{decisions:[本地当天新决定],results:[本地当天新结果],pending:[截至本条更新本事项仍待办的事项]}，用于周结和月结。",
  "当天续写补充当天新增决定和结果；已无待办时明确写 pending:[]。",
  "不要把以前的结果写入今天的新增结果。",
  "实际代码改动和提交分别追加 actions:[{kind:change 或 commit,text:说明,ref:文件及函数或真实提交号}]；同轮新话题后续写入沿用原 id 或相同标题。",
  "只写脱敏内容，不写真实账号、密码、密钥等隐私；不在聊天里重复这份记录。",
  "用户明确要求记住偏好时，草稿写入成功后，在最终回复中保留用户原意并说明落点为「对话详情→话题记录」；写入失败就说明失败。",
  "不要提前在过程消息中确认，也不要声称已写入长期画像。",
  "画像候选仍在成功结束后处理，请保留到最终草稿。",
  "本轮若发生用户纠正或愤怒事件，在对应话题条目上附加 profileCandidate 字段：{rule, ref, anger}，仅记录长期规则，跳过临时偏好，rule 为蒸馏后的一行祈使句，ref 为吐血表条目编号，anger 为布尔值；没有纠正或愤怒事件就不要附加。",
].join('');

// Ordinary drafts publish on success. Explicit checkpoints also survive interruption.
export function topicWriter(root,onChange){
  const turns=new Map(), pending=new Map();
  async function prepare(id, firstHandoff = false){
    await pending.get(id);
    const rows=firstHandoff ? await readTopics(root,id) : [], draft=path.join(folder(root,id),randomUUID()+'.json');
    await fs.mkdir(path.dirname(draft),{recursive:true,mode:0o700});
    const handoff = firstHandoff && { kind:'application', value:JSON.stringify(rows.map(row=>{
      const {id,at,title,stage,summary,requirement,actions,kind,day,category,period,items}=row;
      return {id,at,title,stage,summary,requirement,actions,kind,day,category,period,
        items:items?.map(({sources,...item})=>({...item,sources:sources.map(({id,at,turnId})=>({id,at,turnId}))})),
      };
    })) };
    return {draft,handoff,context:{kind:'application',value:JSON.stringify({本轮话题草稿路径:draft,记录要求:topicGuidance})},
      recall:{kind:'application',value:JSON.stringify({已有话题路径:index(root,id),查找要求:'需要回到旧话题时读取记录，沿用已有话题 id。'})}};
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
        const {title,summary,mainline}=item;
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
  return {prepare,bind,put,abandon:draft=>fs.rm(draft,{force:true}).catch(()=>{}),finish:save,checkpoint:(id,turn)=>save(id,turn,null,true)};
}

// Call from the direct conversation's protocol stream, with its public id.
export function updateTopicFromEvent(topics, id, method, params) {
  if (!id) return;
  if (method === 'item/completed' && ['commandExecution','mcpToolCall','fileChange','dynamicToolCall'].includes(params.item?.type))
    return topics.checkpoint(id, params.turnId || params.item?.turnId);
  if (method === 'turn/completed') return topics.finish(id, params.turn?.id || params.turnId, params.turn?.status || 'completed');
}
