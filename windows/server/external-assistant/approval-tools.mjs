import { conversationBinding, projectsFor } from './project-data.mjs';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { invoke } from './invoke.mjs';
import { denied } from './access.mjs';
import { executeOutput } from './output-tools.mjs';
import { executeRoomTransfer } from './room-transfer.mjs';
import { executeForward } from './history-tools.mjs';
import path from 'node:path';

const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function checkRemoval(deps,p,operation,id,revision) {
  if (p.kind!=='personal' || path.resolve(p.root)!==path.resolve(deps.projectRoot)) throw denied();
  if (operation==='channel_delete') {
    const entries=await deps.modelProviders.sharedConfig.list(undefined,{force:true});
    const row=entries.find(entry=>entry.id===id);
    if (!row || row.version!==revision || row.hasCredential!==false || row.configured || row.isCurrent) throw denied();
    return row.name;
  }
  const data=await invoke(deps.imageRoutes,'/api/settings/image-generation');
  const row=data.configurations.find(entry=>entry.id===id);
  if (!row || data.revision!==revision || row.hasUserKey || row.hasGroupKey || row.userId) throw denied();
  return row.name;
}
const binding = (p,t) => {
  const row=p.conversations.find(c=>c.threadId===t);
  if (!row || row.targetProjectId && row.targetProjectId!==p.projectId) throw denied();
  return conversationBinding(p,row);
};
export async function versionFor(deps,p,operation,params) {
  const {thread,item}=params;
  const target=binding(p,thread);
  if (operation==='queue_remove') {
    const pending=deps.followUpQueue.list(thread).find(q=>q.id===item);
    if (!pending) throw denied();
    return digest(pending);
  }
  if (operation.startsWith('goal_')) {
    const {goal}=await invoke(deps.conversationRoutes,'/api/session/goal',{query:target});
    return digest(goal ?? null);
  }
  const session=p.employeeId && p.mainThreadId===thread
    ? await deps.employeeRuntime.readSession(p.employeeId,{readOnly:true,limit:1})
    : await deps.conversations.findSession(thread,'all',{readOnly:true,limit:1});
  return digest([session?.sourceRevision,session?.updatedAt,session?.messages?.at(-1)?.id,
    deps.museMessages?.revision?.(thread)]);
}

// Called exclusively after the owner has claimed the exact fingerprint in the review panel.
export async function executeApproved(deps,plan) {
  const {projectId,operation,revision,params,actor,credentialId}=plan;
  if (!await deps.access.allows({actor,credentialId,projectId,repair:plan.repair})) throw denied();
  const [p] = await projectsFor(deps.directory,id=>id===projectId);
  if (!p) throw denied();
  if (operation==='employee_confirm') {
    if (p.employeeId!==params.employee || p.mainThreadId!==revision) throw denied();
    const snapshot=await deps.employeeRuntime.getStatus(p.employeeId);
    if (snapshot.threadId!==revision || snapshot.status?.active || snapshot.modificationConfirmed) throw denied();
    const result=await deps.employeeRuntime.confirmModification(p.employeeId);
    return {employee:p.employeeId,confirmed:result.employee.modificationConfirmed};
  }
  if (operation === 'room_share' || operation === 'room_forward') return executeRoomTransfer(deps, plan);
  if (['message_forward','conversation_forward'].includes(operation)) return executeForward(deps,plan);
  if (['channel_delete','image_config_delete'].includes(operation)) {
    await checkRemoval(deps,p,operation,params.id,revision);
    if (operation==='channel_delete') {
      await invoke(deps.channelRoutes,'/api/model-channels',{body:{action:'delete',id:params.id,expectedVersion:revision}});
    } else {
      await invoke(deps.imageRoutes,'/api/settings/image-generation',{body:{action:'delete',id:params.id,revision}});
    }
    return {id:params.id,deleted:true};
  }
  if (['image_generate','image_edit','photo_job'].includes(operation)) return executeOutput(deps,plan);
  if (operation==='disable_rule' || operation==='employee_rule_remove') {
    if (!p.employeeId || p.employeeId!==params.employee) throw denied();
    const proposal=deps.employeeGrowth.get(p.employeeId).proposals.find(q=>q.id===params.rule);
    if (!proposal || digest(proposal)!==revision) throw denied();
    const status=operation==='disable_rule'?'disabled':'deleted';
    const result=await deps.employeeGrowth.changeRule(p.employeeId,params.rule,status,{requestId:plan.callId});
    return {id:params.rule,status:result.status};
  }
  if (await versionFor(deps,p,operation,params)!==revision) throw denied();
  if (operation==='queue_remove') {
    await invoke(deps.queueRoutes,'/api/session/queue',{
      externalActor:actor,body:{threadId:params.thread,itemId:params.item,action:'remove'},
    });
    return {item:params.item,state:'removed'};
  }
  const actions={goal_clear:'goal',goal_set:'goal',conversation_revert:'revert',conversation_review:'review'};
  if (!Object.hasOwn(actions,operation)) throw denied();
  const body={...binding(p,params.thread),...params.body};
  if (operation==='goal_set') {
    for (const file of body.attachmentIds || []) await deps.readFile(p,file);
    body.submissionId = plan.callId;
  }
  await invoke(deps.conversationRoutes,'/api/session/'+actions[operation],{externalActor:actor,body,method:operation==='goal_clear'?'DELETE':'POST'});
  return {threadId:params.thread,state:'submitted'};
}

export function registerApprovals({deps,register,thread,id,workError}) {
  const ownerActions={
    review:'处理待审批事项',assistant_issue:'发放助手接入令牌',assistant_revoke:'撤销助手接入令牌',
    assistant_grant:'调整助手项目范围和权限',credentials_view:'本人查看凭证',credentials_update:'本人更新凭证',
    connection_connect:'连接云账号',connection_disconnect:'解除云账号连接',share_link:'生成带访问权限的分享链接',
    channel_save:'添加或修改模型配置',channel_delete:'删除模型配置',channel_cleanup:'清理空渠道',
    image_config_save:'添加或修改图片配置',image_config_delete:'删除图片配置',usage_credentials_set:'更新用量账号',
    provider_model_check:'输入密钥查询模型',secret_input:'在安全输入框录入凭证',
    employee_rule_review:'处理员工规则提案',profile_review:'处理画像提案',
  };
  register('owner_action_request','请求本人在 Negus 操作。target 仅填公开对象名或编号，严禁提交凭证、令牌和验证码。使用 approval_list(id) 查本人反馈。',
    {action:z.enum(Object.keys(ownerActions)),target:z.string().trim().min(1).max(160)},async(a,p,_,ctx)=>{
      if (/[:/]\/|[?&=\r\n]|\b(?:sk-|Bearer\s)/i.test(a.target)) throw workError('仅填写公开对象名称或编号');
      const result=await deps.requestApproval(p,ctx,{operation:a.action,target:a.target,revision:'manual',
        summary:ownerActions[a.action],manual:true});
      return {...result,href:'/?'+new URLSearchParams({view:'settings',settings:'external',project:p.projectId})};
    },false,true);
  const reason=z.string().trim().min(1).max(360);
  const target=id.refine(value=>!value.includes('*') && value!=='.' && value!=='..');
  const request=(name,description,schema,build)=>register(name,description,{...schema,reason},async(a,p,_,ctx)=>{
    const plan=await build(a,p);
    return deps.requestApproval(p,ctx,{...plan,summary:description+' · '+a.reason});
  },false,true);
  request('employee_confirm_request','申请确认员工执行修改',{employee:id},(a,p)=>{
    if (!p.mainThreadId || p.employeeId!==a.employee) throw denied();
    return {operation:'employee_confirm',target:p.name,revision:p.mainThreadId,params:{employee:a.employee}};
  });
  for(const [name,label,fields,params] of [
    ['goal_clear','清除目标',{},()=>({})],
    ['conversation_revert','回退到指定轮次前',{beforeTurn:id},a=>({body:{beforeTurnId:a.beforeTurn}})],
  ]) {
    request(name+'_request',label,{thread:id,...fields},async(a,p)=>{
      thread(p,a.thread);
      const values={thread:a.thread,...params(a)};
      return {operation:name,target:[a.thread,a.beforeTurn || a.item].filter(Boolean).join('/'),
        revision:await versionFor(deps,p,name,values),params:values};
    });
  }
  for (const [name,label] of [['employee_rule_remove','删除员工规则'],['disable_rule','停用员工规则']]) {
    request(name+'_request',label,{employee:id,rule:id},(a,p)=>{
      if (p.employeeId!==a.employee) throw denied();
      const row=deps.employeeGrowth.get(a.employee).proposals.find(v=>v.id===a.rule);
      if (!row) throw denied();
      return {operation:name,target:a.employee+'/'+a.rule,revision:digest(row),params:{employee:a.employee,rule:a.rule}};
    });
  }
  for (const [operation,label] of [['channel_delete','渠道'],['image_config_delete','图片配置']]) {
    request(operation+'_request','申请删除无凭证的'+label,{id,revision:id},async(a,p)=>{
      const key=operation==='channel_delete'?a.id.replace(/^ccswitch_/,''):a.id;
      const name=await checkRemoval(deps,p,operation,key,a.revision);
      return {operation,target:name+' · '+key,revision:a.revision,params:{id:key}};
    });
  }
  // These handoffs record a decision for the owner. They never run a shell,
  // publish a release, or distribute project content from arbitrary arguments.
  const proposals={
    external_send:'对外发送', repository_change:'仓库变更', deployment:'部署或回退', data_delete:'删除数据',
    cloud_change:'云资源变更',maintenance:'服务维护',channel_cleanup:'清理空渠道',
  };
  for(const [operation,label] of Object.entries(proposals)){
    request(operation+'_request','申请'+label+'，由本人执行',{target,revision:id},a=>({operation,target:a.target,revision:a.revision}));
  }
  request('approval_request','向本人提交操作提案',{operation:z.enum(Object.keys(proposals)),target,revision:id},
    a=>({operation:a.operation,target:a.target,revision:a.revision}));
}
