import { createToolGroups, signature } from './mcp-tool-groups.mjs';
import { registerComputerTools } from '../computer-control/computer-tools.mjs';
import { registerConnectionTools } from '../connections/connection-tools.mjs';
import { registerConversationImageTools } from '../image-generation/conversation-image-tools.mjs';
import { registerHandoffTools } from './handoff-tools.mjs';
import { plugins } from '../plugins.mjs';
import { registerRoomTools } from './room-tools.mjs';
import { inheritedSettings, registerTaskCommands } from './task-commands.mjs';
import { registerConversationTools } from './conversation-tools.mjs';
import { registerWorkspaceTools } from './workspace-tools.mjs';
import { registerLatencyTools } from '../ops-latency/routes.mjs';
import { registerSystemTools } from './system-tools.mjs';
import { registerApprovals } from './approval-tools.mjs';
import { registerOutputTools } from './output-tools.mjs';
import { registerFileTools, fileAccess } from './file-tools.mjs';
import { registerTaskQueries } from './task-queries.mjs';
import { registerHistoryTools } from './history-tools.mjs';
import { registerModelTools } from './model-tools.mjs';
import path from 'node:path';
import { missingProjectThread, projectData, projectsFor } from './project-data.mjs';
import { McpServer } from '@modelcontextprotocol/server';
import { assistantRequestId } from '../tasks/assistant-work.mjs';
import { deviceHome, chatUrl, taskChatUrl, groupUrl, parseMessageLink } from '../conversations/links.mjs';
import { z } from 'zod';
import { registerProjectTools } from './project-tools.mjs';
import { readPins } from '../project-directory/routes.mjs';
import { denied } from './access.mjs';
import { randomUUID } from 'node:crypto';
import { isClientFeature } from '../http/feature-usage.mjs';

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
  async function archived(p, listing = () => conversations.listSessions('all', true)) {
    if (!p.root) return p.conversations.filter(c => c.archived);
    const rows = await listing();
    const tasks = p.conversations.filter(c => c.archived && (p.employeeId || c.role === 'task'));
    return tasks.concat(rows.filter(row => row.cwd && path.resolve(row.cwd) === path.resolve(p.root)
      && (row.directoryProjectId ? row.directoryProjectId === p.projectId : !p.employeeId)
      && !tasks.some(item => item.threadId === row.threadId)
      && !row.nativeSubagent && !deps.agentConversationStore?.findByRuntimeSession('codex',row.threadId)).map(row => ({...row,role:'standard'})));
  }
  const exactHistoryReads = new Set(['message_get','message_markdown_get','message_copy','message_playback_get','message_link_file_read','message_file_get']);
  const historyReads = new Set(['message_list','message_get','message_markdown_get','message_playback_get',
    'queue_list','message_link_file_read','message_copy','message_file_get','turn_outputs','conversation_details','topic_list','topic_get','share_link']);
  const groups = createToolGroups(expose);
  function expose(name, desc, schema, write, execute, invalidFeature = () => name) {
    // The SDK rejects malformed arguments before calling execute. Keep those
    // attempts distinct from business failures and never store the input.
    const standard = schema['~standard'];
    const inputSchema = { '~standard': { ...standard, async validate(input) {
      const parsed = await standard.validate(input);
      if (!parsed.issues?.length) return parsed;
      const { actor } = await access.identify(secret);
      const callId = randomUUID(), feature = invalidFeature(input);
      deps.usage?.start({source:'mcp',actor,feature,callId})('invalid',400);
      try { await events.append('@access',{actor,tool:feature,callId,state:'invalid',reason:'validation'}); }
      catch { console.warn('[mcp] 校验失败事件写入失败', callId); }
      const error = parsed.issues.map(issue => [issue.path?.join('.'), issue.message].filter(Boolean).join(' ')).join(', ');
      throw Error(JSON.stringify({callId,error:present(error)}));
    } } };
    if (schema.shape) deps.describeTool?.(name, plugins.find(plugin => plugin.actions.includes(name))?.name, signature(name, schema), desc);
    server.registerTool(name,{description: desc, inputSchema,
      annotations:{readOnlyHint:!write,destructiveHint:name==='conversation_delete',openWorldHint:false}},
      execute);
  }
  function register(name, desc, fields, run, catalog = false, write = false, options = {}) {
    const request = write && options.requestRequired !== false && !fields.submissionId ? { requestId: options.requestId || (options.nativeAttachment ? id.optional() : id) } : {};
    const schema = { ...(!catalog && { project: options.nativeAttachment ? id.optional() : id }), ...fields, ...request };
    const execute = async (args, transport) => {
      const original = await access.identify(secret);
      const callId = randomUUID();
      const activeThreads = deps.latency && name !== 'assistant_latency_list' && (original.runtime || original.nativeTools)
        ? [...new Set([original.dotOrigin, ...(original.threadIds || [])].filter(Boolean))]
          .map(thread => ({ thread, status:deps.execution?.getStatus?.(thread) })).filter(row => row.status?.active && row.status.turnId) : [];
      const observed = activeThreads.length === 1 ? activeThreads[0] : undefined;
      const mcpStage = stage => {
        if (observed) deps.latency.turn(observed.thread,observed.status.turnId,stage,{id:callId});
      };
      mcpStage('mcp_received');
      const feature = name==='owner_action_request' ? name+'.'+args.action
        : name==='feature_use' && isClientFeature(args.feature) ? args.feature : name;
      const finish = deps.usage?.start({source:'mcp', actor:original.actor, feature, callId,
        requestId:args.submissionId || args.requestId, scope:[original.id,args.project,args.thread]});
      let auditProject = '@access';
      let p, projects = [];
      let stage = 'project_scope';
      try {
        if (name === 'message_get') {
          if (args.link !== undefined) {
            if (args.thread !== undefined || args.message !== undefined) throw workError('请只提供链接，或同时提供对话和消息编号');
            const { threadId, messageId } = parseMessageLink(args.link, await deps.messageLinkOrigins?.());
            const { link: _link, ...rest } = args;
            args = { ...rest, thread: threadId, message: messageId };
          } else if (!args.thread || !args.message) throw workError('请提供消息链接，或同时提供对话和消息编号');
        }
        const messageShare = name === 'share_link' && args.message !== undefined;
        const historyScope = args.thread && !args.room && (exactHistoryReads.has(name) || messageShare) ? await directory?.forMessage?.(args.thread) : null;
        if (!options.skipDirectory && !(options.nativeAttachment && args.project === undefined)) {
          projects = await projectsFor(historyScope ? { list: () => historyScope } : directory);
        }
        p = projects.find(p=>p.projectId===args.project);
        if (!catalog && projects.length && !['task_list','photo_job_list'].includes(name)) {
          const roomId = args.sourceRoom || args.room;
          let matches = [];
          if (roomId) matches = projects.filter(item => rooms(item).some(room => room.id === roomId));
          else if (args.thread) {
            matches = projects.filter(item => item.conversations.some(row => row.threadId === args.thread
              && (!row.targetProjectId || row.targetProjectId === item.projectId)));
            if (!matches.length && (historyReads.has(name) || name === 'conversation_archive_set' && !args.archived)) {
              const rows = historyScope ? (historyScope.history.archived ? [historyScope.history] : []) : await conversations?.listSessions?.('all', true) || [];
              for (const item of projects) {
                const row = (await archived(item, () => rows)).find(c => c.threadId === args.thread);
                if (row) {
                  matches.push(item);
                  if (!item.conversations.some(c => c.threadId === args.thread)) item.conversations.push(row);
                }
              }
            }
          } else if (args.artifact || name === 'approval_open' && args.kind === 'artifact') {
            matches = projects.filter(item => records(item).some(row => row.id === (args.artifact || args.id)));
          } else if (args.id && ['approval_open','approval_list'].includes(name)) {
            for (const item of projects) {
              if ((await deps.approvals.list(item.projectId)).some(row => row.id === args.id)
                || name === 'approval_list' && reviews(item).some(row => row.id === args.id)) matches.push(item);
            }
          } else if (name === 'photo_job_get' && deps.lynnTasks) {
            const job = await deps.lynnTasks.get(args.job);
            matches = projects.filter(item => item.projectId === job?.projectId);
          } else if (args.task || args.parent) {
            matches = projects.filter(item => data.ownedTasks(item).some(task => task.id === (args.task || args.parent)));
          } else if (args.file && !options.skipDirectory) {
            matches = projects.filter(item => deps.museMessages?.submittedFile?.(item.projectId,args.file)
              || records(item).some(record => record.versions.some(v => v.sourceMediaId === args.file)));
          } else if (args.employee && (name.startsWith('employee_') || name === 'disable_rule_request')) {
            matches = projects.filter(item => item.employeeId === args.employee);
          }
          if (!p && !matches.length && original.taskId && args.project &&
              ['artifact_list','artifact_record','web_output_create','file_upload','file_read'].includes(name)) {
            const named = projects.filter(item => item.name === args.project);
            const task = deps.tasks?.taskById?.(original.taskId);
            if (named.length === 1 && named[0].projectId === (task?.workProjectId || task?.source?.projectId)) matches = named;
          }
          if (matches.length === 1) {
            p = matches[0];
            args = { ...args, project: p.projectId };
          }
        }
        if (p) auditProject = p.projectId;
        await events.append(auditProject,{actor:original.actor,tool:name,callId,state:'started'});
        const taskImages = Boolean(original.runtime && original.taskId && original.threadIds?.length);
        const chat = (original.nativeTools || taskImages) && deps.chatPluginAttachments;
        const outputKey = chat && args.file && chat.outputKey(args.file, original.id);
        const nativeAttachment = Boolean(options.nativeAttachment && chat && (outputKey || (original.nativeTools && original.pluginActor)) && args.project === undefined);
        if (options.nativeAttachment && taskImages && !args.project && !nativeAttachment)
          throw workError('请在出图的原对话读取，或使用当前任务生成的图片编号。项目文件请指定所属项目。');
        if (!catalog && !p && !nativeAttachment) throw denied();
        if (p && historyScope) {
          const row = p.conversations.find(item => item.threadId === args.thread);
          if (row) row.historyOwner = { cwd: historyScope.history.cwd, projectId: historyScope.history.directoryProjectId };
        }
        if (write) {
          if (options.nativeAttachment && !nativeAttachment && !args.requestId)
            throw Object.assign(Error('请提供请求编号'), { statusCode: 400, publicWorkError: true });
          stage = 'protected_input';
          if (protectedValues.some(s => JSON.stringify(args).includes(s))) throw denied();
        }
        const signals = [transport?.signal,deps.requestSignal].filter(Boolean);
        const checkIdentity = async () => {
          const current = await access.identify(secret);
          if (current.revision !== original.revision) throw denied();
        };
        const ctx = { outputKey, taskImages, checkIdentity, callId, actor:original.actor, credentialId:original.id, signal:signals.length ? AbortSignal.any(signals) : undefined,
          runtime: original.runtime === true, senderAgent:original.pluginActor, taskId: original.taskId, nativeTools: original.nativeTools === true, threadIds: original.threadIds || [], dotOrigin: original.dotOrigin, dotAgent: original.dotAgent, pluginActor: nativeAttachment ? original.pluginActor : undefined, requestId:args.requestId };
        stage = 'business_action';
        mcpStage('mcp_action_start');
        const invoke = async () => {
          try { return await run(args,p,projects,ctx); }
          finally { mcpStage('mcp_action_end'); }
        };
        // Waiting changes delivery only. Reuse the same approval when retrying with another wait preference.
        const { waitForDecision, ...receiptArgs } = args;
        let result = write && deps.receipts && !options.ownReceipt && !nativeAttachment && name !== 'queue_add' ? await deps.receipts(name,receiptArgs,ctx,invoke) : await invoke();
        if (result?.kind === 'action' && result.state === 'pending' && deps.approvals?.wait) {
          deps.broadcast?.({type:'feature_changed',feature:name});
          result = await deps.approvals.wait(p.projectId,result,ctx.signal,waitForDecision);
        }
        stage = 'access_after_action';
        await checkIdentity();
        const asyncState = write && ['pending','accepted','running','queued','failed','interrupted'].includes(result?.state);
        const state = result?.execution?.state === 'failed' ? 'failed' : result?.state === 'rejected' ? 'rejected' : result?.isError ? 'failed' : result?.replayed ? 'replayed' : result?.startup?.state || (asyncState ? result.state : 'completed');
        if (name !== 'conversation_model_set' || result?.replayed) {
          const objectId = result?.threadId || result?.task?.id || result?.id || result?.artifact || result?.message?.id
            || result?.room?.id || result?.proposal?.id || args.thread || args.entry || args.file;
          await events.append(auditProject,{actor:original.actor,tool:name,callId,state,objectId});
        }
        finish?.(state);
        if (write && !result?.waitState && options.broadcast !== false && !['replayed','denied','failed','interrupted'].includes(state)) {
          deps.broadcast?.({ type:'feature_changed', feature:name });
        }
        if (options.rawMcpResult) return { ...result, structuredContent: { ...result.structuredContent, callId },
          content: result.content.map((item,i) => item.type === 'text'
            ? { ...item, text: (i === 0 ? 'callId=' + callId + ' ' : '') + present(item.text) } : item) };
        const payload = JSON.stringify({callId,...result},(key,value)=> /^(?:credentialId|apiKey|token|groupKey|userKey|path|cwd|executionRoot|developerInstructions|instructions|rawResponse)$/i.test(key)?undefined:present(value));
        return { ...(result?.startup && ['denied','failed','interrupted'].includes(result.startup.state)?{isError:true}:{}),
          ...(nativeAttachment && { structuredContent: JSON.parse(payload) }), content:[{type:'text',text:payload}] };
      } catch (error) {
        const state = error.name === 'AbortError' ? 'interrupted' : error.statusCode===403 ? 'denied' : 'failed';
        finish?.(state,error.statusCode || (state==='interrupted'?499:500));
        const reason = error.missingProjectThread ? 'thread_scope' : error.auditReason || (error.statusCode === 403 ? stage : undefined);
        await events.append(auditProject,{actor:original.actor,tool:name,callId,reason,state});
        const message = state === 'interrupted' ? '传输已取消'
          : error.statusCode === 403 ? '对象不存在或已删除'
          : error.publicWorkError ? present(error.message)
          : error.code === 'ENOENT' ? '该项目缺少所需资料文件'
          : error.statusCode === 409 ? '对象状态发生变化，请重新读取后操作'
          : error.statusCode === 400 ? '参数与当前对象不匹配'
          : write ? '操作失败，请按调用编号查看项目记录' : '读取失败，请按调用编号在项目中核查';
        return { isError:true,content:[{type:'text',text:JSON.stringify({callId,error:message})}] };
      } finally { mcpStage('mcp_return'); }
    };
    groups.register(name, desc, z.strictObject(schema), write,
      deps.runLocal ? (args,context) => deps.runLocal(() => execute(args,context)) : execute);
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
  registerRoomTools(tools);
  const assign = registerTaskCommands(tools);
  const taskQueries = registerTaskQueries(tools);
  registerHandoffTools(register, {
    handoff: async ({ action, ...input }, ctx) => {
      if (action === 'groupNotice') {
        const source = input.sourceTask || ctx.taskId;
        const ledger = source && deps.tasks?.taskTarget?.(source)?.ledger;
        if (ledger?.invokeHandoff) return ledger.invokeHandoff(source, { action, ...input });
        if (input.sourceTask || !deps.runtimeOperations?.handoff) throw workError('请指定正在协作的群任务编号');
      }
      if (deps.runtimeOperations?.handoff && !input.project && !input.taskIds) {
        const receipt = await deps.runtimeOperations.handoff({ action, ...await inheritedSettings(deps, ctx, input), ...input });
        if (!input.waitForResult) return receipt;
        return { ...select(receipt, ['id','state','result','error','nextStatusCheckAt']),
          startup: select(receipt.startup, ['confirmed','state','message','threadId','turnId','model','modelProviderId','reasoningEffort','error']) };
      }
      const projects = directory?.list ? await projectsFor(directory) : [];
      if (action === 'followup' || action === 'delegate' || action === 'background') {
        const parent = input.taskId && projects.find(item => data.ownedTasks(item).some(task => task.id === input.taskId));
        const project = parent || projects.find(item => item.projectId === input.project)
          || (!input.project && projects.length === 1 && projects[0]);
        if (!project) throw workError(input.taskId ? '未找到任务' : '请指定工作项目编号');
        const run = assign(parent ? 'task_followup' : 'task_create');
        return run({ task: input.taskId, employee: input.agentId, title: input.title, brief: input.instructions,
          inheritModel: input.inheritModel, waitForResult: input.waitForResult,
          model: input.model, modelProviderId: input.modelProviderId, effort: input.reasoningEffort }, project, projects, ctx);
      }
      const result = {};
      if (input.delegatesOnly || !input.taskIds) {
        result.delegates = (deps.employeeRegistry?.list?.() || [])
          .map(({ id, name, responsibility }) => ({ id, name, responsibility }));
      }
      if (input.delegatesOnly) return result;
      if (!input.taskIds && input.project && !projects.some(project => project.projectId === input.project))
        throw workError('未找到该项目，请用 project_list 核对项目编号。');
      const scoped = input.project && !input.taskIds ? projects.filter(project => project.projectId === input.project) : projects;
      const wanted = input.taskIds ? new Set(input.taskIds) : null;
      const rows = new Map();
      for (const project of scoped) {
        for (const row of taskQueries.taskRows(project)) {
          if (wanted && !wanted.has(row.id)) continue;
          if (!rows.has(row.id)) rows.set(row.id, row);
        }
      }
      result.tasks = input.taskIds
        ? [...new Set(input.taskIds)].map(id => rows.get(id)).filter(Boolean)
        : [...rows.values()];
      return result;
    },
  });
  register('report_background_progress', '向当前后台任务的原对话报告可独立交付的阶段结果；重复提交沿用同一请求编号。',
    { text: z.string().trim().min(1).max(3000) }, async (args, _, __, ctx) => {
      if (!deps.runtimeOperations?.reportProgress) throw workError('未关联正在运行的后台任务');
      return deps.runtimeOperations.reportProgress(args);
    }, true, true, { ownReceipt: true });
  registerConversationTools(tools);
  registerWorkspaceTools(tools);
  registerSystemTools(tools);
  registerLatencyTools(tools);
  registerConnectionTools(register, deps.connection, deps.openSecret);
  registerComputerTools(register, deps.computerCommand);
  registerApprovals(tools);
  register('project_list','列出项目；查各项目对话数用 conversation_count',{},async (a,p,projects)=>({projects:projects.map(v=>select(v,projectFields))}),true);
  register('feature_use','记录一次实际执行的客户端功能；业务调用的结果由原工具自动记录',
    {feature:id},a=>{
      if (!isClientFeature(a.feature)) throw workError('请按实际操作填写功能名，例如展开话题用 topic_get、预览图片用 image_view');
      if (!deps.usage) throw workError('当前实例未配置功能使用台账');
      return {feature:a.feature};
    });
  register('project_get','读取项目身份和当前置顶对象',{},async(a,p)=>{
    const result=select(p,projectFields);
    const pins=await readPins(projectRoot);
    const ids=new Set([p.employeeId?'employee:'+p.employeeId:'project:'+p.id,
      ...p.conversations.map(c=>c.threadId),...rooms(p).map(room=>'group:'+room.id)]);
    return {...result,pins:[...ids].filter(id=>id && pins.times[id]).sort((a,b)=>pins.times[b]-pins.times[a])};
  });
  const readMessage = registerHistoryTools(tools);
  register('artifact_list','列出项目成果及版本',{},async(a,p)=>({artifacts:records(p).map(v=>({...select(v,['id','taskId','messageId','currentVersion']),versions:v.versions.map(x=>select(x,['version','name','mimeType','size','status','reviewDecision','sourceMediaId','htmlPreview']))}))}));
  register('approval_list','查询审批、本人操作和执行结果。指定 id 可查询已结束的请求。',
    {id:id.optional(),pendingOnly:z.boolean().default(true)},async(a,p)=>({
      items:[...reviews(p),...await deps.approvals.list(p.projectId)].filter(x=>a.id ? x.id===a.id : !a.pendingOnly || x.state==='pending'),
    }));
  register('approval_open','打开指定审批的本人办理位置，并读取原记录状态；决定由本人提交',
    {id,kind:z.enum(['action','artifact'])},async(a,p)=>{
      const items = a.kind === 'artifact' ? reviews(p) : await deps.approvals.list(p.projectId);
      const item = items.find(row=>row.id===a.id);
      if (!item) throw denied();
      return {id:item.id,state:item.state,href:deviceHome()+'?'+new URLSearchParams({
        view:'settings',settings:'external',project:p.projectId,approval:item.id,approvalKind:a.kind,
      })};
    });
  register('share_link','获取对话、指定消息、群或任务的 Negus 站内链接，访问者使用自己的 Negus 登录。',{thread:id.optional(),message:id.optional(),room:id.optional(),task:id.optional()},async(a,p)=>{
    if ([a.thread,a.room,a.task].filter(Boolean).length>1) throw workError('请只指定一个目标');
    if (a.message && !a.thread) throw workError('生成消息链接需要对话编号');
    if (a.thread) {
      const row = thread(p, a.thread);
      if (a.message) {
        const href = chatUrl({ ...row, agentId: row.agentId || p.employeeId, messageId: a.message });
        if (!href) throw workError('请提供完整的对话和消息编号');
        await readMessage(p, a);
        return { href };
      }
      return { href: chatUrl({ ...row, agentId: row.agentId || p.employeeId }) };
    }
    if (a.room) {
      if (!rooms(p).some(row => row.id === a.room)) throw denied();
      return { href: groupUrl(a.room) };
    }
    if (a.task) {
      const {task,roomId}=resolveTask(p,a.task);
      if (roomId) return {href:groupUrl(roomId)};
      const href = taskChatUrl(task);
      if (!href) throw workError('该任务缺少对话记录');
      return {href};
    }
    return { href: deviceHome() };
  });

  registerProjectTools(tools);
  register('external_activity_list','按游标追溯外部助手的项目活动',{after:id.optional()},(a,p)=>events.list(p.projectId,a.after));
  registerFileTools(tools);
  registerOutputTools(tools);
  registerConversationImageTools(register, deps.conversationImageClient || deps.imageService, deps);
  register('usage_get','读取本实例用量、余额、倍率与刷新时间',{refresh:z.boolean().optional()},async a=>{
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
