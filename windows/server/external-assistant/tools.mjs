import { createToolGroups } from './mcp-tool-groups.mjs';
import { registerComputerTools } from '../computer-control/computer-tools.mjs';
import { registerConnectionTools } from '../connections/connection-tools.mjs';
import { registerConversationImageTools } from '../image-generation/conversation-image-tools.mjs';
import { registerHandoffTools } from './handoff-tools.mjs';
import { plugins } from '../plugins.mjs';
import { registerRoomTools } from './room-tools.mjs';
import { registerTaskCommands } from './task-commands.mjs';
import { registerConversationTools } from './conversation-tools.mjs';
import { registerWorkspaceTools } from './workspace-tools.mjs';
import { registerSystemTools } from './system-tools.mjs';
import { registerApprovals } from './approval-tools.mjs';
import { registerOutputTools } from './output-tools.mjs';
import { registerFileTools, fileAccess } from './file-tools.mjs';
import { registerTaskQueries } from './task-queries.mjs';
import { registerHistoryTools } from './history-tools.mjs';
import { registerModelTools } from './model-tools.mjs';
import { registerDotTools } from '../dot/tools.mjs';
import path from 'node:path';
import { missingProjectThread, projectData, projectsFor, projectMismatchMessage } from './project-data.mjs';
import { McpServer } from '@modelcontextprotocol/server';
import { assistantRequestId } from '../tasks/assistant-work.mjs';
import { chatUrl, taskChatUrl, groupUrl } from '../conversations/links.mjs';
import { z } from 'zod';
import { registerProjectTools } from './project-tools.mjs';
import { readPins } from '../project-directory/routes.mjs';
import { denied, grantCoversProject } from './access.mjs';
import { recordRuntimeAdmission } from './runtime-admissions.mjs';
import { randomUUID } from 'node:crypto';

const id = z.string().min(1).max(240);
const select = (o, fields) => Object.fromEntries(fields.filter(k => o?.[k] !== undefined).map(k => [k,o[k]]));
const projectFields = ['projectId','name','kind'];
const threadFields = ['threadId','title','role','updatedAt','messageCount','createdBy','creatorName'];
const workError = message => Object.assign(Error(message), { publicWorkError: true });
export function externalTools(deps) {
  const {access,secret,directory,events,conversations,projectRoot,media,fushengUsage,readWebVersion}=deps;
  const data = projectData(deps);
  const { rooms, records, reviews, resolveTask } = data;
  const server = new McpServer({ name: 'negus-projects', version: '1.0.0' });
  const protectedValues=[deps.workspaceToken,secret].filter(x=>typeof x==='string' && x.length>=12);
  Object.assign(deps, fileAccess(deps,records,protectedValues));
  const present=value=>typeof value!=='string'?value:protectedValues.reduce((text,token)=>text.replaceAll(token,'[已隐藏]'),value)
    .replace(/([?&](?:token|access|api_key)=)[^&#\s)]+/gi,'$1[已隐藏]')
    .replace(/((?:authorization\s*:\s*)?bearer\s+)[A-Za-z0-9._~+/-]{16,}/gi,'$1[已隐藏]');
  async function archived(p) {
    if (!p.root || p.employeeId) return p.conversations.filter(c => c.archived);
    const rows = await conversations.listSessions('all', true);
    const tasks = p.conversations.filter(c => c.role === 'task' && c.archived);
    return tasks.concat(rows.filter(row => row.cwd && path.resolve(row.cwd) === path.resolve(p.root)
      && !row.nativeSubagent && !deps.agentConversationStore?.findByRuntimeSession('codex',row.threadId)));
  }
  const historyReads = new Set(['message_list','message_get','turn_outputs','conversation_details','topic_list','topic_get','share_link']);
  const groups = createToolGroups(expose);
  function expose(name, desc, schema, write, execute, invalidFeature = () => name) {
    // The SDK rejects malformed arguments before calling execute. Keep those
    // attempts distinct from business failures and never store the input.
    const standard = schema['~standard'];
    const inputSchema = { '~standard': { ...standard, async validate(input) {
      const parsed = await standard.validate(input);
      if (parsed.issues?.length && deps.usage) {
        const actor = await access.authorize(secret);
        deps.usage.start({source:'mcp',actor:actor.actor,feature:invalidFeature(input)})('invalid',400);
      }
      return parsed;
    } } };
    deps.describeTool?.(name, desc, plugins.find(plugin => plugin.actions.includes(name))?.name);
    server.registerTool(name,{description: desc, inputSchema,
      annotations:{readOnlyHint:!write,destructiveHint:false,openWorldHint:false}},
      execute);
  }
  function register(name, desc, fields, run, catalog = false, write = false, options = {}) {
    const request = write && options.requestRequired !== false && !fields.submissionId ? { requestId: options.requestId || (options.nativeAttachment ? id.optional() : id) } : {};
    const schema = { ...(!catalog && { project: options.nativeAttachment ? id.optional() : id }), ...fields, ...request };
    const execute = async args => {
      const original = await access.authorize(secret);
      const callId = randomUUID();
      const feature = name==='owner_action_request' ? name+'.'+args.action : name;
      const finish = deps.usage?.start({source:'mcp', actor:original.actor, feature, callId,
        requestId:args.submissionId || args.requestId, scope:[original.id,args.project,args.thread]});
      let auditProject = '@access';
      let p, projects = [];
      let stage = 'project_scope';
      try {
        projects = await projectsFor(directory,project => grantCoversProject(original, project));
        p = projects.find(p=>p.projectId===args.project);
        if (p) auditProject = p.projectId;
        await events.append(auditProject,{actor:original.actor,tool:name,callId,state:'started'});
        const nativeAttachment = Boolean(options.nativeAttachment && original.nativeTools && original.pluginActor &&
          deps.chatPluginAttachments && args.project === undefined);
        if (!catalog && !p && !nativeAttachment) throw denied();
        if (p && !write && args.thread && historyReads.has(name) && !p.conversations.some(c=>c.threadId===args.thread)) {
          const row = (await archived(p)).find(c=>c.threadId===args.thread);
          if (!row) throw missingProjectThread(args.thread);
          p.conversations.push(row);
        }
        const checkGrant = async () => {
          const previous = stage;
          stage = 'access_recheck';
          if ((await access.authorize(secret)).revision !== original.revision) throw denied();
          stage = previous;
        };
        if (write) {
          if (options.nativeAttachment && !nativeAttachment && !args.requestId)
            throw Object.assign(Error('请提供请求编号'), { statusCode: 400, publicWorkError: true });
          stage = 'protected_input';
          if (protectedValues.some(s => JSON.stringify(args).includes(s))) throw denied();
          await checkGrant();
          if (p && original.runtime) recordRuntimeAdmission(projectRoot, original, projects);
        }
        const ctx = { callId, actor:original.actor, credentialId:original.id, checkGrant, taskId: original.taskId, nativeTools: original.nativeTools === true, threadIds: original.threadIds || [], dotOrigin: original.dotOrigin, dotAgent: original.dotAgent, pluginActor: nativeAttachment ? original.pluginActor : undefined, requestId:args.requestId };
        stage = 'business_action';
        const invoke = () => run(args,p,projects,ctx);
        const result = write && deps.receipts && !options.ownReceipt && !nativeAttachment && name !== 'queue_add' ? await deps.receipts(name,args,ctx,invoke) : await invoke();
        stage = 'access_after_action';
        const current = await access.authorize(secret);
        if (current.revision !== original.revision) throw denied();
        const asyncState = write && ['pending','accepted','running','queued','failed','interrupted'].includes(result?.state);
        const state = result?.isError ? 'failed' : result?.replayed ? 'replayed' : result?.startup?.state || (asyncState ? result.state : 'completed');
        if (name !== 'conversation_model_set' || result?.replayed) {
          const objectId = result?.threadId || result?.task?.id || result?.id || result?.artifact || result?.message?.id
            || result?.room?.id || result?.proposal?.id || args.thread || args.entry || args.file;
          await events.append(auditProject,{actor:original.actor,tool:name,callId,state,objectId});
        }
        finish?.(state);
        if (write && options.broadcast !== false && !['replayed','denied','failed','interrupted'].includes(state)) {
          deps.broadcast?.({ type:'feature_changed', feature:name });
        }
        if (options.rawMcpResult) return { ...result, content: result.content.map(item =>
          item.type === 'text' ? { ...item, text: present(item.text) } : item) };
        const payload = JSON.stringify({callId,...result},(key,value)=> /^(?:credentialId|apiKey|token|groupKey|userKey|path|cwd|executionRoot|developerInstructions|instructions|rawResponse)$/i.test(key)?undefined:present(value));
        return { ...(result?.startup && ['denied','failed','interrupted'].includes(result.startup.state)?{isError:true}:{}),
          ...(nativeAttachment && { structuredContent: JSON.parse(payload) }), content:[{type:'text',text:payload}] };
      } catch (error) {
        finish?.(error.statusCode===403 ? 'denied' : 'failed',error.statusCode || 500);
        const reason = error.missingProjectThread ? 'thread_scope' : error.auditReason || (error.statusCode === 403 ? stage : undefined);
        await events.append(auditProject,{actor:original.actor,tool:name,callId,reason,state:error.statusCode===403?'denied':'failed'});
        const message = error.statusCode === 403 ? projectMismatchMessage(p,projects,error) || '当前项目未授权此对象'
          : error.publicWorkError ? present(error.message)
          : error.code === 'ENOENT' ? '该项目缺少所需资料文件'
          : error.statusCode === 409 ? '对象状态发生变化，请重新读取后操作'
          : error.statusCode === 400 ? '参数与当前对象不匹配'
          : write ? '操作失败，请按调用编号查看项目记录' : '读取失败，请按调用编号在项目中核查';
        return { isError:true,content:[{type:'text',text:JSON.stringify({callId,error:message})}] };
      }
    };
    groups.register(name, desc, z.strictObject(schema), write,
      deps.runLocal ? args => deps.runLocal(() => execute(args)) : execute);
  }
  const thread = (p,t) => { const row=p.conversations?.find(c=>c.threadId===t); if(!row || !t) throw missingProjectThread(t); return row; };
  const employees = (project, projects) => new Set([
    ...projects.map(p => p.employeeId).filter(Boolean),
    ...(project.agentIds || []), ...rooms(project).flatMap(r => r.agentIds || []),
  ]);
  const write = (name, description, schema, run) => register(name, description, schema, run, false, true);
  const request = (p, ctx, action) => assistantRequestId(p.projectId, ctx.credentialId, action, ctx.requestId);
  const tools = {
    ...data, deps, register, thread, archived, select, id, workError, media, protectedValues, conversations, threadFields,
    employees, write, request,
  };
  registerModelTools(tools);
  registerDotTools(tools);
  registerRoomTools(tools);
  registerTaskCommands(tools);
  registerHandoffTools(register, deps.runtimeOperations);
  register('report_background_progress', '向当前后台任务的原对话报告可独立交付的阶段结果；重复提交沿用同一请求编号。',
    { text: z.string().trim().min(1).max(3000) }, async (args, _, __, ctx) => {
      if (!deps.runtimeOperations?.reportProgress) throw denied();
      await ctx.checkGrant();
      return deps.runtimeOperations.reportProgress(args);
    }, true, true, { ownReceipt: true });
  registerConversationTools(tools);
  registerWorkspaceTools(tools);
  registerSystemTools(tools);
  registerConnectionTools(register, deps.connection, deps.openSecret);
  registerComputerTools(register, deps.computerCommand);
  registerApprovals(tools);
  register('project_list','列出本人已授权的项目',{},async (a,p,projects)=>({projects:projects.map(v=>select(v,projectFields))}),true);
  register('project_get','读取授权项目身份和当前置顶对象',{},async(a,p)=>{
    const result=select(p,projectFields);
    const pins=await readPins(projectRoot);
    const ids=new Set([p.employeeId?'employee:'+p.employeeId:'project:'+p.id,
      ...p.conversations.map(c=>c.threadId),...rooms(p).map(room=>'group:'+room.id)]);
    return {...result,pins:[...ids].filter(id=>id && pins.times[id]).sort((a,b)=>pins.times[b]-pins.times[a])};
  });
  registerHistoryTools(tools);
  registerTaskQueries(tools);
  register('artifact_list','列出项目成果及版本',{},async(a,p)=>({artifacts:records(p).map(v=>({...select(v,['id','taskId','messageId','currentVersion']),versions:v.versions.map(x=>select(x,['version','name','mimeType','size','status','reviewDecision','sourceMediaId']))}))}));
  register('approval_list','查询审批、本人操作和执行结果。指定 id 可查询已结束的请求。',
    {id:id.optional(),pendingOnly:z.boolean().default(true)},async(a,p)=>({
      items:[...reviews(p),...await deps.approvals.list(p.projectId)].filter(x=>a.id ? x.id===a.id : !a.pendingOnly || x.state==='pending'),
    }));
  register('share_link','获取授权对象的 Negus 站内链接，访问者使用自己的 Negus 登录。',{thread:id.optional(),room:id.optional(),task:id.optional()},(a,p)=>{
    if ([a.thread,a.room,a.task].filter(Boolean).length>1) throw workError('请只指定一个目标');
    if (a.thread) {
      const row = thread(p, a.thread);
      return { href: chatUrl({ ...row, agentId: row.agentId || p.employeeId }) };
    }
    if (a.room) {
      if (!rooms(p).some(row => row.id === a.room)) throw denied();
      return { href: groupUrl(a.room) };
    }
    if (a.task) {
      const {task}=resolveTask(p,a.task,true);
      if (task.source?.kind!=='assistant') throw denied();
      const href = taskChatUrl(task);
      if (!href) throw workError('该任务缺少对话记录');
      return {href};
    }
    return { href: '/' };
  });

  registerProjectTools(tools);
  register('external_activity_list','按游标追溯外部助手的项目活动',{after:id.optional()},(a,p)=>events.list(p.projectId,a.after));
  registerFileTools(tools);
  registerOutputTools(tools);
  registerConversationImageTools(register, deps.conversationImageClient);
  register('usage_get','读取用量、余额、倍率与刷新时间，仅限个人主项目',{refresh:z.boolean().optional()},async(a,p)=>{
    if (p.kind!=='personal' || path.resolve(p.root)!==path.resolve(deps.projectRoot)) throw denied();
    const s=await fushengUsage.read({force:!!a.refresh});
    return {asOf:s.updatedAt,queryDate:s.queryDate,usage:select(s.today,['amountUsd','requests','tokens']),
      account:select(s.account,['balanceUsd','historicalUsageUsd','historicalRequests']),
      featuredGroup:select(s.featuredGroup,['name','ratio']),groupRatios:s.groupRatios};
  });
  register('version_get','读取 Negus 当前网页版本',{},async()=>select(await readWebVersion(),['buildId','builtAt']));
  for (const plugin of plugins) {
    try { plugin.register?.(tools); }
    catch (error) { console.warn('插件注册失败', plugin.id, error.message); }
  }
  groups.flush(deps.describeGroup);
  return server;
}
