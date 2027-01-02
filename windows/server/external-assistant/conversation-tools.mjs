import { assistantSource, conversationBinding as binding, missingProjectThread, projectThread } from './project-data.mjs';
import { changeSchema as focusChange, isForeground, projectFocusRows } from '../status-panel/focus.mjs';
import { searchConversations } from '../conversations/routes/conversation-history-routes.mjs';
import { versionFor } from './approval-tools.mjs';
import { z } from 'zod';
import { denied, localActor } from './access.mjs';
import { maxUploadBytes, maxFiles } from '../media/attachment-limits.mjs';
import { attachmentInput, prepareUpload } from './file-tools.mjs';
import { canSend } from './messages.mjs';
import { isReasoningEffort } from '../models/reasoning-efforts.mjs';
import { isInternalTaskResult } from '../conversations/content-preview.mjs';
import { invoke } from './invoke.mjs';
import { readPins } from '../project-directory/routes.mjs';
import { mainMessageTime, sortPinned } from '../project-directory/conversation-order.mjs';

export function registerConversationTools({ deps, register, thread, select, id, workError, rooms, threadFields, ownedTasks, archived, conversations, protectedValues=[] }) {
  const { conversationRoutes, conversationForward, followUpQueue, museMessages, execution } = deps;
  const text = z.string().trim().min(1).max(32000);
  const title = z.string().trim().min(1).max(120);
  const fields = [...threadFields, 'archived', 'main','nativeSubagent'];
  const archiveScope = z.union([z.boolean(), z.literal('all')]).optional();
  const pagination = {archive:archiveScope,archived:archiveScope,cursor:id.optional(),limit:z.int().min(1).max(200).optional()};
  async function list(a,p) {
    if (a.archive !== undefined && a.archived !== undefined && a.archive !== a.archived)
      throw workError('归档筛选请只指定一个值');
    const scope = a.archived ?? a.archive ?? false;
    let rows;
    if (scope === 'all') {
      const activeRows = p.conversations.filter(c => !c.archived);
      const activeIds = new Set(activeRows.map(row => row.threadId));
      const archivedRows = (await archived(p)).filter(row => !activeIds.has(row.threadId));
      rows = [...activeRows, ...archivedRows.map(row => ({ ...row, archived: true }))];
    } else {
      rows = scope ? await archived(p) : p.conversations.filter(c => !c.archived);
    }
    const term = (a.query || a.filter)?.toLowerCase();
    let search;
    if (a.query) {
      const result = await Promise.all((scope === 'all' ? [false, true] : [Boolean(scope)]).map(flag =>
        searchConversations(deps, a.query, flag, AbortSignal.timeout(30000))));
      search = { matches: new Set(result.flatMap(row => [...row.matches])), failed: result.some(row => row.failed) };
    }
    if (term) rows = rows.filter(c=>c.title?.toLowerCase().includes(term) || search?.matches.has(c.threadId));
    const { times } = await readPins(deps.projectRoot);
    rows = sortPinned(rows.map(row => {
      const agentId = row.agentId || (row.role === 'standard' && !row.main ? undefined : p.employeeId);
      const main = row.main ?? (row.threadId === p.mainThreadId);
      const time = main && agentId ? mainMessageTime(row) : row.lastActivityAt || row.updatedAt;
      return { ...row, time, agentId, main };
    }), new Map(Object.entries(times)));
    const start = a.cursor ? rows.findIndex(c=>c.threadId === a.cursor) + 1 : 0;
    if (a.cursor && !start) throw denied();
    const page = rows.slice(start,start+(a.limit ?? rows.length));
    return {threads:page.map(row=>select(row,fields)),total:rows.length,next:start+page.length<rows.length?page.at(-1)?.threadId:null,
      ...(search?.failed ? {partial:true} : {})};
  }
  register('conversation_list','按项目查会话，可筛选标题或归档记录（archive 传 all 时同时列出活跃和归档）；total 为筛选后的总数，下一页把 next 传回 cursor',{...pagination,filter:title.optional()},list);
  register('conversation_search','按标题或消息正文搜索本项目会话',{...pagination,query:title},list);
  register('conversation_count','一次返回各项目及所有项目的活跃、归档和总对话数',{},async (_,__,projects)=>{
    let allArchived;
    const listing = () => allArchived ??= conversations.listSessions('all', true);
    const counts = [];
    for (const project of projects) {
      const activeRows = project.conversations.filter(row => !row.archived);
      const activeIds = new Set(activeRows.map(row => row.threadId));
      const archivedCount = (await archived(project, listing)).filter(row => !activeIds.has(row.threadId)).length;
      counts.push({projectId:project.projectId,name:project.name,active:activeRows.length,archived:archivedCount,total:activeRows.length+archivedCount});
    }
    return {
      total:counts.reduce((sum,row)=>sum+row.total,0),
      active:counts.reduce((sum,row)=>sum+row.active,0),
      archived:counts.reduce((sum,row)=>sum+row.archived,0),
      projects:counts,
    };
  },true);

  function command(name, description, schema, action, map = () => ({})) {
    register(name,description,{thread:id,...schema},async (a,p,_,ctx)=>{
      const restore = name === 'conversation_archive_set' && !a.archived;
      const row = restore ? (await archived(p)).find(c=>c.threadId===a.thread) : projectThread(p,a.thread);
      if (!row) throw missingProjectThread(a.thread);
      if (row.nativeSubagent) throw Object.assign(denied(), { auditReason: 'native_subagent' });
      const mapped=map(a,ctx);
      const body = { ...binding(p,row), ...mapped };
      if (name==='goal_set' && mapped.objective) body.createOnly = true;
      for (const file of mapped.attachmentIds || []) await deps.readFile(p,file);
      const result = name==='conversation_review' ? null : await invoke(conversationRoutes,
        '/api/session/'+(restore?'unarchive':action),{body,externalActor:ctx.actor});
      if (name==='conversation_review' || result?.confirmReplacement) {
        const params={thread:a.thread,body:mapped};
        return deps.requestApproval(p,ctx,{operation:name,target:a.thread,params,
          revision:await versionFor(deps,p,name,params),
          summary:name==='goal_set'?'替换当前目标 · '+mapped.objective.slice(0,300):'启动原生代码审查'});
      }
      const session = result?.session || result;
      return {threadId:session?.threadId || a.thread,...select(session,['title','createdBy','creatorName','model','modelProvider','reasoningEffort','archived','status','goal','queued','operation','autoCompactThreshold','phase'])};
    },false,true);
  }
  command('conversation_rename','改名后按回执 threadId、title 核验',{title},'name',a=>({name:a.title}));
  command('conversation_review','申请在空闲会话启动原生审查',{},'review');
  register('conversation_copy','保留单聊或群聊历史建立独立副本',
    {thread:id.optional(),room:id.optional(),title:title.optional()},async(a,p,_,ctx)=>{
      if (!!a.room === !!a.thread) throw workError('请选择一个会话或群聊');
      if (a.room && !rooms(p).some(room=>room.id===a.room)) throw denied();
      const row = a.thread && thread(p,a.thread);
      if (row && !canSend(row)) throw denied();
      const source = row ? binding(p,row) : {roomId:a.room};
      const {session} = await invoke(conversationRoutes,'/api/session/copy',{
        externalActor:ctx.actor,body:{...source,title:a.title},
      });
      return select(session,fields);
    },false,true);
  command('conversation_fork','从已完成的轮次建立分支',{turn:id},'fork',a=>({lastTurnId:a.turn}));
  command('conversation_transfer','按渠道限定模型建立续聊副本',{model:id,effort:id.optional()},'provider-copy',
    (a,ctx)=>({model:a.model,reasoningEffort:a.effort,requestId:ctx.callId}));
  command('conversation_effort_set','调整当前会话推理强度',{effort:id.refine(isReasoningEffort)},
    'reasoning-effort',a=>({reasoningEffort:a.effort}));
  register('conversation_delete','按编号永久删除已授权的对话，非归档。返回逐条结果，保留运行中、待回传及关联成果的对话。',
    {threads:z.array(id).min(1).max(100),permanent:z.literal(true),stopTurnId:id.optional().describe('仅本人明确要求停止并删除单条后台时，传首次删除返回的轮次编号')},async(a,p,_,ctx)=>{
      if (!ctx.runtime && ctx.actor!==localActor) throw workError('外部接入请使用 data_delete_request 提交本人处理');
      const rows = new Map(p.conversations.map(row=>[row.threadId,row]));
      if (a.threads.some(t=>!rows.has(t))) for (const row of await archived(p)) rows.set(row.threadId,row);
      const targets = a.threads.map(t=>{
        if (!rows.has(t) || ctx.threadIds.includes(t)) throw workError('请核对项目内的目标编号，排除当前对话');
        return binding(p,rows.get(t));
      });
      return invoke(conversationRoutes,'/api/session/delete',{body:{targets,permanent:a.permanent,stopTurnId:a.stopTurnId},externalActor:ctx.actor});
    },false,true);
  command('conversation_archive_set','归档或恢复普通会话，按回执 threadId、archived 核验',{archived:z.boolean()},'archive');
  command('context_policy_set','设置自动压缩阈值，null 恢复默认',{threshold:z.int().positive().nullable()},
    'context/settings',a=>({autoCompactThreshold:a.threshold}));
  command('context_compact','请求立即压缩上下文',{},'context/compact');
  const submissionModels = z.strictObject({model:id,reasoningEffort:z.string().refine(isReasoningEffort),continueCurrent:z.boolean().optional(),initialOnly:z.boolean().optional(),whenIdle:z.boolean().optional()}).optional();
  command('goal_set','设置原生目标、预算或状态，提供新目标会替换原目标',{objective:z.string().trim().min(1).max(1000000).optional(),files:z.array(id).max(maxFiles).optional(),budget:z.int().positive().optional(),
    queue:z.boolean().optional(),modelSettings:submissionModels,state:z.enum(['active','paused','complete']).optional()},'goal',(a,ctx)=>{
    if (!a.objective && !a.budget && !a.state) throw workError('请指定目标、预算或状态');
    if (a.files?.length && !a.objective) throw workError('请填写附件对应的目标');
    return {objective:a.objective,status:a.state,queue:a.queue,modelSettings:a.modelSettings,tokenBudget:a.budget,attachmentIds:a.files,submissionId:ctx.callId};
  });
  const query = (p,t,action) => invoke(conversationRoutes,'/api/session/'+action,{query:binding(p,thread(p,t))});
  const panel = (p,t,section) => invoke(conversationRoutes,'/api/session/status-panel',
    {query:{...binding(p,thread(p,t)),section}});
  register('conversation_details','按会话查询活动历史、已发布话题、后台任务、日程记录或基本信息',
    {thread:id,section:z.enum(['activity','topics','tasks','schedules','schedule','info']),limit:z.int().min(1).max(100).default(30),
      offset:z.int().nonnegative().default(0)},async(a,p)=>{
    const row = thread(p,a.thread);
    if (a.section === 'info') return {conversation:select(row,fields),status:status(p,a.thread)};
    const section = a.section === 'schedule' ? 'schedules' : a.section;
    const data = await panel(p,a.thread,section);
    let rows = data.activities || data.items || data;
    if (a.section === 'tasks') {
      const allowed = new Set(ownedTasks(p).map(task=>task.id));
      rows = rows.filter(task=>allowed.has(task.id));
    }
    if (section === 'schedules') rows = rows.map(schedule=>({
      ...select(schedule,['id','name','schedule','status','nextRunAt']),
      runs:(schedule.runs || []).map(run=>select(run,['createdAt','status'])),
    }));
    const end = a.offset + a.limit;
    return {[section]:rows.slice(a.offset,end),next:end < rows.length ? end : null,
      ...(section === 'schedules' && { warnings:data.warnings || [] })};
  });
  register('topic_list','读取对话详情中的话题和周期总结',{thread:id},async(a,p)=>({
    topics:await panel(p,a.thread,'topics'),
  }));
  register('topic_get','展开单个话题或日、周、月总结，查看需求、进度和结果',{thread:id,topic:id},async(a,p)=>{
    const rows = await panel(p,a.thread,'topics');
    const topic = rows.find(t=>t.id===a.topic);
    if (!topic) throw denied();
    return {topic};
  });
  register('goal_get','查看目标、预算及消耗',{thread:id},(a,p)=>query(p,a.thread,'goal'));
  const foreground = (p,t) => {
    const row = thread(p,t);
    if (!isForeground(row)) throw denied();
    return row;
  };
  register('focus_get','读取本次目标、关键限制、原话与版本号',{thread:id},
    (a,p)=>deps.topicRecords.focus.read(foreground(p,a.thread).threadId));
  register('focus_daily','读取本项目前台对话的每日总结、未来预期工作和想法。传 thread 限定单个对话。',
    {thread:id.optional()},(a,p)=>{
      const rows = a.thread ? [foreground(p,a.thread)] : p.conversations;
      return deps.topicRecords.focus.daily(projectFocusRows({...p,conversations:rows}));
    });
  register('focus_update','调整本次目标，不启动执行。用 focus_get 的 revision；create、edit 传完整 goal（title 一句具体目标、constraints 关键限制），除 create 外传目标 id。',
    {thread:id,...focusChange.shape},({thread:t,project,requestId,...body},p,_,ctx)=>
      deps.topicRecords.focus.change(foreground(p,t).threadId,body,assistantSource(p,ctx).actor),false,true);
  register('context_get','查看对话上下文和压缩策略',{thread:id},(a,p)=>query(p,a.thread,'context'));
  const question = async (p,t) => {
    const {request} = await query(p,t,'user-input');
    return request?.required ? null : request;
  };
  register('question_get','查看普通业务选择',{thread:id},async(a,p)=>{
    const current = await question(p,a.thread);
    if (current) return {question:current};
    const active = execution.getStatus(a.thread)?.active;
    return {question:null,active:!!active,hint:active?'助手仍在处理，等本轮回复后核对一次。':'没有待答卡片，停止轮询。'};
  });
  register('question_editing','正在填写普通问题，延长当前等待时间',{thread:id,question:z.union([id,z.int()]),turn:id},
    async(a,p)=>invoke(conversationRoutes,'/api/session/user-input',{
      body:{...binding(p,thread(p,a.thread)),requestId:a.question,turnId:a.turn,editing:true}}),false,true);
  register('question_answer','回答指定对话中的业务选项或自填问题',{thread:id,question:z.union([id,z.int()]),choices:z.record(id,z.string().min(1).max(32000))},
    async(a,p,_,ctx)=>{
      const current = await question(p,a.thread);
      if (!current || String(current.requestId) !== String(a.question)) throw workError('该问题已结束或编号不匹配，请重新读取 question_get');
      const answers = Object.fromEntries(Object.entries(a.choices).map(([id,value]) => [id,{answers:[value]}]));
      return invoke(conversationRoutes,'/api/session/user-input',{
        externalActor:ctx.actor,
        submitAnswer: (text,submissionId,answerTurnId) => museMessages.submit({answerTurnId,project:p.projectId,thread:a.thread,text,submissionId},ctx,deps),
        body:{...binding(p,thread(p,a.thread)),
        requestId:current.requestId,turnId:current.turnId,answers}});
    },false,true);

  const status = (p,t) => {
    thread(p,t);
    return select(execution.getStatus(t),['phase','label','detail','active','turnId','startedAt','updatedAt','activities','notices']);
  };
  register('execution_get','查看当前执行状态与步骤',{thread:id},(a,p)=>status(p,a.thread));
  register('activity_list','查看当前轮次活动',{thread:id},(a,p)=>({activities:status(p,a.thread).activities || []}));
  register('turn_interrupt','停止目标对话的指定当前轮次',{thread:id,turn:id},(a,p)=>
    invoke(conversationRoutes,'/api/session/interrupt',{body:{...binding(p,thread(p,a.thread)),turnId:a.turn}}),false,true);

  register('submission_get','按回执编号或原提交号查询排队、运行与失败状态',{thread:id,submissionId:id},async(a,p,_,ctx)=>{
    const row = thread(p,a.thread);
    const submissionId = museMessages.resolveSubmission(ctx.actor,p.projectId,a.thread,a.submissionId);
    const result = await invoke(conversationRoutes,'/api/session/submission',{
      query:{...binding(p,row),submissionId},
    });
    if (result.state === 'unknown') throw denied();
    return result;
  });
  const queueItem = item => ({authorName:'我',...select(item,['id','text','submissionId','state','createdAt','updatedAt',
    'authorName','authorId','held','error','dispatchSubmissionId','modelSettings']),
    attachments:(item.attachments || []).map(file=>select(file,['id','name','mimeType','size']))});
  const visibleQueue = items => items.filter(item=>!isInternalTaskResult(item.text));
  register('queue_list','读取等待发送的指令',{thread:id},(a,p)=>{
    thread(p,a.thread);
    return {items:visibleQueue(followUpQueue.list(a.thread)).map(queueItem)};
  });
  const message = {text:z.string().trim().max(32000).default(''),attachment:attachmentInput.optional(),
    files:z.array(id).max(maxFiles).optional()};
  const limits = '支持单个 base64 附件 attachment 或 file_upload 返回的 files 编号，合计最多 6 件，每件 20 MiB。';
  async function send(a,p,_,ctx) {
    if (a.employee && p.employeeId !== a.employee) throw denied();
    const target = a.employee ? p.mainThreadId : a.thread;
    if (!target) throw workError('请先调用 employee_open');
    if (!canSend(thread(p,target))) throw denied();
    const files = a.files || [];
    if (!a.text && !a.attachment && !files.length) throw workError('请提供正文或附件');
    if (files.length + Number(!!a.attachment) > maxFiles || new Set(files).size !== files.length)
      throw workError('请提供最多 6 个不同的附件');
    const uploads = a.attachment ? [prepareUpload(a.attachment,deps.media,protectedValues,workError)] : [];
    for (const file of files) {
      const {entry,version} = deps.locate(p,file);
      if (version.size > maxUploadBytes) throw workError('单个附件上限 20 MiB');
      const bytes = await deps.readFile(p,file);
      if (bytes.length > maxUploadBytes) throw workError('单个附件上限 20 MiB');
      uploads.push({name:entry.name,mimeType:entry.mimeType,sha256:version.sha256,size:bytes.length,upload:()=>entry});
    }
    return museMessages.submit({...a,thread:target,text:a.text || '',submissionId:a.submissionId || ctx.requestId},ctx,deps,uploads);
  }
  if (museMessages && followUpQueue) register('message_submit','向对话发送，accepted 表示已受理，使用 submission_get 核对执行，retryUnaccepted 可重试未被接收的原提交。'+limits,
    {thread:id,submissionId:id,retryUnaccepted:z.boolean().optional(),modelSettings:submissionModels,...message},send,false,true);
  register('queue_add','追加消息，held 为真时等待显式发送。可指定排队模型与思考强度，确认跨渠道接续时传 continueCurrent=true。'+limits,
    {thread:id,held:z.boolean().default(false),...message,
      modelSettings:z.strictObject({model:id,reasoningEffort:z.string().refine(isReasoningEffort),continueCurrent:z.boolean().optional()}).optional()},(a,...args)=>send({...a,queued:true},...args),false,true);
  register('employee_message','向已打开的员工主对话发送留言。'+limits,
    {employee:id,modelSettings:submissionModels,...message},send,false,true);
  function queueAction(name,desc,schema,action) {
    register(name,desc,{thread:id,item:id,...schema},async(a,p,_,ctx)=>{
      thread(p,a.thread);
      const result = await invoke(deps.queueRoutes,'/api/session/queue',{
        externalActor:ctx.actor,body:{threadId:a.thread,itemId:a.item,action:a.mode==='retry'?'retry':action,text:a.text,direction:a.direction},
      });
      return {item:queueItem(result.item),order:visibleQueue(result.items).map(q=>q.id)};
    },false,true);
  }
  queueAction('queue_edit','编辑等待中的指令',{text},'edit');
  queueAction('queue_move','移动等待中的指令',{direction:z.enum(['up','down'])},'move');
  queueAction('queue_retry','重试发送失败的排队指令',{},'retry');
  queueAction('queue_dispatch','重试或立即发送排队指令',{mode:z.enum(['retry','now'])},'sendNow');
  queueAction('queue_remove','移除队列项',{},'remove');
  register('forward_targets','查看各项目可转发的普通对话和员工主对话，排除来源对话',{thread:id},async(a,p)=>{
    thread(p,a.thread);
    const targets = await conversationForward.listTargets();
    return {targets:targets.filter(c=>c.threadId!==a.thread)};
  });
  register('conversation_summarize','生成独立摘要，消耗模型额度',{thread:id},async(a,p)=>{
    thread(p,a.thread);
    const result=await conversationForward.summarize(a.thread);
    return typeof result==='string'?{summary:result}:select(result,['summary','text','title','createdAt','generatedAt','messageCount','firstMessageId','lastMessageId']);
  },false,true);
}
