import { createHash } from 'node:crypto';
import path from 'node:path';
import { denied } from './access.mjs';
import { readJsonFile, writeJsonFileAtomic } from '../persistence/json-file.mjs';
import { executeApproved } from './approval-tools.mjs';

const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function approvalInbox(events,deps) {
  let pending=Promise.resolve();
  function serialize(fn) {
    const job=pending.then(fn);
    pending=job.catch(()=>{});
    return job;
  }
  const planPath=id=>path.join(deps.projectRoot,'runtime/external-work/approvals',id+'.json');
  async function list(project) {
    const items=new Map();
    for (const row of await events.history(project)) {
      if (row.tool==='approval_requested' && row.approval) {
        items.set(row.callId,{...row.approval,id:row.callId,actor:row.actor,state:'pending',at:row.at,kind:'action'});
      } else if (row.tool==='approval_decided' && items.has(row.callId)) {
        items.get(row.callId).state=row.state;
      } else if (row.tool==='approval_execution' && items.has(row.callId)) {
        items.get(row.callId).execution={state:row.state,result:row.approval};
      }
    }
    return [...items.values()];
  }
  async function request(p,ctx,{operation,target,revision,summary,params,manual}) {
    if (![operation,target,revision,summary,ctx.requestId].every(x=>typeof x==='string'&&x.length>0&&x.length<=2048)) throw denied();
    const projectId=p.projectId;
    const {actor,credentialId,requestId}=ctx;
    const callId=digest([actor,credentialId,projectId,operation,requestId]);
    const plan={projectId,actor,credentialId,callId,operation,target,revision,summary,params,manual};
    const fingerprint=digest(plan);
    return serialize(async()=>{
      const existing=(await list(projectId)).find(x=>x.id===callId);
      if (existing) {
        if (existing.fingerprint!==fingerprint) {
          // Pending records keep their original signed payload and owner confirmation.
          const stored = existing.executable && await readJsonFile(planPath(callId), null);
          if (!stored || digest(stored)!==existing.fingerprint) throw denied();
          const {repair: historicalField, ...current} = stored;
          if (digest(current)!==fingerprint) throw denied();
        }
        return existing;
      }
      if (params) await writeJsonFileAtomic(planPath(callId),plan,{mode:0o600});
      const approval={operation,target,revision,title:summary,fingerprint,executable:!!params,requestCallId:ctx.callId,manual};
      await events.append(projectId,{tool:'approval_requested',actor,callId,state:'pending',approval});
      return {id:callId,...approval,state:'pending',kind:'action'};
    });
  }
  async function decide(project,id,fingerprint,decision) {
    const {item,plan}=await serialize(async()=>{
      const item=(await list(project)).find(x=>x.id===id);
      if (!item || item.state!=='pending' || item.fingerprint!==fingerprint) throw denied();
      if (decision!=='reject' && decision!==(item.manual?'confirm':'approve')) throw denied();
      const plan=item.executable && decision==='approve' ? await readJsonFile(planPath(id)) : null;
      if (plan && (digest(plan)!==fingerprint || plan.projectId!==project)) throw denied();
      item.state=decision==='reject'?'rejected':item.manual?'owner_confirmed':'approved';
      await events.append(project,{tool:'approval_decided',callId:id,actor:'owner',state:item.state});
      return {item,plan};
    });
    if (!plan) {
      deps.usage?.settle(item.requestCallId,item.state);
      return item;
    }
    const record = (state,approval)=>events.append(project,{tool:'approval_execution',callId:id,actor:plan.actor,state,approval});
    await record('started');
    try {
      const result=await executeApproved(deps,plan);
      await record('completed',result);
      deps.usage?.settle(item.requestCallId,'completed');
      deps.broadcast?.({type:'feature_changed',feature:plan.operation});
      return {...item,execution:{state:'completed',result}};
    } catch (error) {
      await record('failed', {
        error: error?.publicError
          ? { ...error.publicError, ...(error.runId ? { runId: error.runId } : {}) }
          : { code: 'operation_failed', message: error instanceof Error ? error.message : String(error) },
      });
      deps.usage?.settle(item.requestCallId,'failed');
      return {...item,execution:{state:'failed'}};
    }
  }
  return {list,request,decide};
}
