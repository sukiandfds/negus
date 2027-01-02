import { providerModel } from './model-tools.mjs';
import { registerDesktopTools } from './desktop-tools.mjs';
import { z } from 'zod';
import { readStoredTopics } from '../status-panel/topics.mjs';
import { listProfileCandidates, addProfileCandidate, activeProfileRules, isActiveRule } from '../settings/profile-service.mjs';
import { denied } from './access.mjs';
import { missingProjectEmployee } from './project-data.mjs';
import { invoke } from './invoke.mjs';
import { scopeDesktopAutomations } from '../desktop/desktop-automations.mjs';
import { chatUrl } from '../conversations/links.mjs';
import { projectFiles } from '../project-entries/scope.mjs';
import { readProjectManagement } from '../project-management/store.mjs';

export function registerWorkspaceTools({deps, register, thread, id, select, workError, rooms, ownedTasks}) {
  const {employeeRuntime, employeeGrowth, projectRoot, topicRecords} = deps;
  const text = z.string().trim().min(1).max(4000);
  const employee = (p,a,missing = denied) => {
    if (!p.employeeId || a.employee !== p.employeeId) throw missing(a.employee);
    return p.employeeId;
  };
  register('employee_list','列出员工和主对话',{},(a,p,projects)=>({
    employees:projects.filter(v=>v.employeeId).map(v=>select(v,['employeeId','name','projectId','mainThreadId','capabilities','status'])),
  }),true);
  register('employee_status','查看员工绑定与进度',{employee:id},async(a,p)=>{
    const {status,threadId,employee:entry} = await employeeRuntime.getStatus(employee(p,a,missingProjectEmployee));
    return {threadId,employee:select(entry,['id','name','responsibility','runtimeKind','projectKey']),
      status:select(status,['active','turnId','label','phase','detail','updatedAt'])};
  });
  register('employee_open','建立或打开员工主对话；打开项目经理可指定项目上下文',
    {employee:id,contextProject:id.optional()},async(a,p,projects,ctx)=>{
    const employeeId = employee(p,a,missingProjectEmployee);
    let projectContext;
    if (a.contextProject) {
      if (employeeId !== 'manager') throw workError('项目上下文仅用于打开项目经理对话');
      const context = projects.find(row=>row.projectId===a.contextProject);
      if (!context) throw denied();
      const {project} = await readProjectManagement(projectFiles(context));
      projectContext = {id:context.projectId,title:project.title,phase:project.phase,goal:project.goal};
    }
    const binding = await invoke(deps.agentRoutes,'/api/agent-conversations/open',{
      externalActor:ctx.actor,body:{agentId:employeeId,projectContext},
    });
    return {employeeId:p.employeeId,...binding};
  },false,true);
  register('employee_model_set','设置员工后续使用的渠道、模型与强度',{employee:id,model:id,modelProviderId:id,effort:id.optional()},async(a,p,_,ctx)=>{
    const employeeId = employee(p,a);
    const settings = {model:providerModel(a),modelProviderId:a.modelProviderId,...(a.effort && {reasoningEffort:a.effort})};
    if (p.mainThreadId) {
      await invoke(deps.conversationRoutes,'/api/session/model',{externalActor:ctx.actor,
        body:{...settings,threadId:p.mainThreadId,conversationId:p.mainConversationId}});
    } else {
      await employeeRuntime.updateModelSettings(employeeId,settings);
    }
    return employeeRuntime.getModelSelection(employeeId);
  },false,true);
  register('employee_growth_get','查看员工成长记录和规则提案',{employee:id},(a,p)=>{
    const growth=employeeGrowth.get(employee(p,a,missingProjectEmployee));
    return select(growth,['employeeId','proposals','rules','skills','facts']);
  });
  register('employee_growth_review','定位员工成长提案，读取处理状态，由本人在员工详情决定',
    {employee:id,proposal:id},(a,p)=>{
      const employeeId = employee(p,a,missingProjectEmployee);
      const proposal = employeeGrowth.get(employeeId).proposals.find(item=>item.id===a.proposal);
      if (!proposal) throw denied();
      const href = p.mainThreadId ? chatUrl({threadId:p.mainThreadId,conversationId:p.mainConversationId,agentId:employeeId}) : '';
      return {employeeId,proposal:select(proposal,['id','kind','text','status','writeStatus','error']),
        href:href ? href+'&'+new URLSearchParams({details:'growth',proposal:proposal.id}) : null,section:'记忆与能力'};
    });
  register('employee_rule_propose','提交员工规则候选，等待本人处理',{employee:id,text},async(a,p,_,ctx)=>{
    const proposal = await employeeGrowth.proposeRule(employee(p,a),a.text,ctx.callId,'external:'+ctx.actor);
    return {state:proposal.status,proposal:select(proposal,['id','status','text','createdAt'])};
  },false,true);

  register('project_pin','置顶项目、会话或群',{thread:id.optional(),room:id.optional(),pinned:z.boolean()},async(a,p)=>{
    if (a.thread && a.room) throw workError('请只指定一个置顶目标');
    if (a.thread) thread(p,a.thread);
    if (a.room && !rooms(p).some(r=>r.id===a.room)) throw denied();
    const key=a.room ? 'group:'+a.room : p.employeeId && (!a.thread || a.thread===p.mainThreadId)
      ? 'employee:'+p.employeeId : a.thread || p.mainThreadId || 'project:'+p.id;
    const pins=await invoke(deps.directoryRoutes,'/api/project-directory/pin',{body:{id:key,pinned:a.pinned}});
    return {id:key,pinned:!!pins.times[key],revision:pins.revision};
  },false,true);
  registerDesktopTools({deps, register, id, select, workError});
  async function schedulesFor(p,threadId) {
    const threads = new Set(p.conversations.map(t=>t.threadId).filter(Boolean));
    const {items,checkedAt,coverage,warnings} = scopeDesktopAutomations(await deps.schedules(), threads, threadId);
    const schedules = items.map(s=>({...select(s,['id','name','status','schedule','nextRunAt','lastRunAt','threadId','notificationPolicy','source','warning']),
      runs:s.runs.map(run=>select(run,['threadId','status','createdAt','updatedAt']))}));
    return {schedules,checkedAt,coverage,warnings};
  }
  register('schedule_list','按项目已绑定的会话查询定期任务与最近执行记录',{thread:id.optional()},(a,p)=>{
    if (a.thread) thread(p,a.thread);
    return schedulesFor(p,a.thread);
  });
  register('workspace_get','查看项目任务和关联计划',{},async(a,p)=>({
    tasks:ownedTasks(p).map(t=>select(t,['id','title','state','updatedAt'])),
    ...await schedulesFor(p),
  }));

  register('topic_draft_put','记录本助手进行中轮次的话题，轮次成功后发布',
    {thread:id,turn:id,topic:id.optional(),title:id,mainline:text,summary:text},async(a,p,_,ctx)=>{
      thread(p,a.thread);
      const status=deps.execution.getStatus(a.thread);
      if (!status?.active || status.turnId!==a.turn) throw workError('仅可写入正在执行的轮次，请用 execution_get 核对当前 turnId');
      if (!deps.museMessages.ownsTurn(a.thread,a.turn,ctx.actor)) throw workError('请使用本助手发起的当前轮次记录话题');
      await topicRecords.put(a.thread,a.turn,{id:a.topic,title:a.title,mainline:a.mainline,summary:a.summary});
      return {threadId:a.thread,turnId:a.turn,state:'draft'};
    },false,true);
  async function candidates(p,t) {
    thread(p,t);
    const topics = new Map((await readStoredTopics(projectRoot,t)).map(topic=>[topic.id,topic]));
    return (await listProfileCandidates(projectRoot)).filter(v=>{
      const topic = topics.get(v.topicId);
      return topic && (topic.turnId===v.turnId || topic.turnIds?.includes(v.turnId));
    });
  }
  register('profile_candidates','查看本对话话题相关画像候选',{thread:id},async(a,p)=>({candidates:await candidates(p,a.thread)}));
  register('profile_rules','查看本对话已生效的画像规则',{thread:id},async(a,p)=>{
    const active=await activeProfileRules(projectRoot);
    return {rules:(await candidates(p,a.thread)).filter(c=>c.status==='approved' && isActiveRule(active,c.rule))
      .map(c=>select(c,['rule','topicId','turnId','at']))};
  });
  register('profile_propose','仅提交跨任务长期偏好，临时偏好以“临时偏好：”开头跳过。每条最多25字，多条换行，画像最多20条、含格式500字。合并相似偏好或按最新决定更新时用 replaces 指明原条目正文。',{thread:id,turn:id,topic:id,rule:text,replaces:z.array(text).max(20).optional(),reference:id.optional()},async(a,p,_,ctx)=>{
    thread(p,a.thread);
    const topic=(await readStoredTopics(projectRoot,a.thread)).find(t=>t.id===a.topic);
    if (!topic || (topic.turnId!==a.turn && !topic.turnIds?.includes(a.turn))) throw workError('请在轮次完成后用 topic_list 核对已发布话题和轮次编号');
    if (!deps.museMessages.ownsTurn(a.thread,a.turn,ctx.actor)) throw workError('请使用本助手发起的轮次提交画像候选');
    const {candidate}=await addProfileCandidate(projectRoot,{topicId:a.topic,turnId:a.turn,rule:a.rule,replaces:a.replaces,ref:a.reference});
    return {candidate};
  },false,true);
}
