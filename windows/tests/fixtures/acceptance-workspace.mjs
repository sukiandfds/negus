import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createArtifactService } from '../../server/artifacts/artifact-service.mjs';
import { createEmployeeGrowthService } from '../../server/employee-growth/employee-growth-service.mjs';
import { createEmployeeGrowthStore } from '../../server/employee-growth/employee-growth-store.mjs';
import { createGroupRoomStore } from '../../server/group-chat/group-room-store.mjs';
import { createGroupRoomDirectory } from '../../server/group-chat/group-room-directory.mjs';
import { createMediaService } from '../../server/media/media-service.mjs';
import { createProjectPageDraft } from '../../server/project-management/page-drafts.mjs';
import { createTaskKernel } from '../../server/tasks/task-kernel.mjs';
import { createModelDefaultsStore } from '../../server/models/model-defaults-store.mjs';
import { createCcSwitchConfigService } from '../../server/models/cc-switch-config-service.mjs';
import { createModelChannelRoutes } from '../../server/models/model-channels.mjs';
import { createImageSettingsStore } from '../../server/image-generation/image-settings.mjs';
import { createImageSettingsRoutes } from '../../server/image-generation/routes.mjs';
import { createFushengUsageService } from '../../server/usage-monitor/fusheng-usage-service.mjs';
import { createCloudflareConnection } from '../../server/connections/cloudflare.mjs';
import { createWorkspaceRoutes } from '../../server/desktop/workspace.mjs';
import { createJsonlConversationStore } from '../../server/conversations/jsonl-conversation-store.mjs';
import { createConversationHistoryRoutes } from '../../server/conversations/routes/conversation-history-routes.mjs';
import { statusPanelRoute } from '../../server/status-panel/route.mjs';
import { createProjectActivityIndex } from '../../server/project-status/project-activity-index.mjs';
import { createProgressRoutes } from '../../server/project-progress/routes.mjs';
import { createManagementRoutes } from '../../server/project-management/routes.mjs';
import { externalMessages } from '../../server/external-assistant/messages.mjs';
import { featureUsage } from '../../server/http/feature-usage.mjs';
import { projectEvents } from '../../server/external-assistant/project-events.mjs';
import { visibleMessage } from './rollout-message.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=', 'base64');
const offline = () => { throw Object.assign(Error('隔离资料禁止访问外部服务或启动原生执行'),{statusCode:503,publicWorkError:true}); };

function wave() {
  const file = Buffer.alloc(8044,128);
  file.write('RIFF',0); file.writeUInt32LE(8036,4); file.write('WAVEfmt ',8);
  file.writeUInt32LE(16,16); file.writeUInt16LE(1,20); file.writeUInt16LE(1,22);
  file.writeUInt32LE(8000,24); file.writeUInt32LE(8000,28);
  file.writeUInt16LE(1,32); file.writeUInt16LE(8,34); file.write('data',36); file.writeUInt32LE(8000,40);
  return file;
}

function pdf() {
  const body = ['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] >>'];
  let out = '%PDF-1.4\n';
  const offsets = body.map((row,i)=>{
    const offset = out.length;
    out += (i+1)+' 0 obj\n'+row+'\nendobj\n';
    return offset;
  });
  return out+'xref\n0 4\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')
    +'trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n'+out.length+'\n%%EOF\n';
}

// Explicitly seeded history, never a production receipt. All writable stores
// are constructed below one disposable root. This module starts no server.
export async function createAcceptanceWorkspace() {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(),'negus-acceptance-'));
  const cleanup = [];
  let closing;
  const close = () => closing ??= (async () => {
    const results = await Promise.allSettled(cleanup.map(fn=>Promise.resolve().then(fn)));
    if (results.some(row=>row.status==='rejected')) throw new AggregateError(results.filter(row=>row.status==='rejected').map(row=>row.reason),'隔离存储尚未关闭');
    await rm(projectRoot,{recursive:true,force:true});
  })();
  try {
    const runtime = path.join(projectRoot,'runtime');
    const sessionRoot = path.join(runtime,'codex','sessions');
    const archivedRoot = path.join(path.dirname(sessionRoot),'archived_sessions');
    const employeeRoot = path.join(projectRoot,'employee');
    const allowedRoot = path.join(runtime,'agent-artifacts');
    const progressRoot = path.join(projectRoot,'docs/negus-knowledge/features');
    await Promise.all([sessionRoot,archivedRoot,employeeRoot,allowedRoot,path.join(progressRoot,'feature-records')].map(dir=>mkdir(dir,{recursive:true})));
    const projectId = 'fixture-project', employeeProject = 'fixture-employee-project', employeeId = 'fixture-employee';
    const actor = {id:'external:fixture-assistant',name:'隔离样本助手'};
    const at = new Date().toISOString();
    const ids = Object.fromEntries(['thread','archive','target','employeeThread','taskThread','turn','message','task','failedTask','proposal','room'].map(key=>[key,randomUUID()]));
    const fixtureText = '隔离历史样本\n\n| 项目 | 状态 |\n| --- | --- |\n| 样本 | 历史 |\n\n```text\nfixture data\n```\n\n[项目文件](sample.md)';
    const put = (root,file,data) => writeFile(path.join(root,file),data);
    await Promise.all([
      put(projectRoot,'sample.md','# 隔离项目文件\n'),
      put(allowedRoot,'report.html','<!doctype html><meta charset="utf-8"><h1>隔离成果历史样本</h1>'),
      put(allowedRoot,'report-v2.html','<!doctype html><meta charset="utf-8"><h1>隔离成果历史样本 · 第二版</h1>'),
      put(allowedRoot,'report.pdf',pdf()),put(allowedRoot,'sample.png',png),put(allowedRoot,'sample.wav',wave()),
      put(progressRoot,'FEATURE_STATUS_INDEX.md','## 当前功能\n\n| 编号 | 功能 | 既有记录状态 | 详细来源 |\n| --- | --- | --- | --- |\n| FEAT-901 | 隔离进度样本 | in_progress | [档案](feature-records/FEAT-901.md) |\n'),
      put(path.join(progressRoot,'feature-records'),'FEAT-901.md','---\nstatus: in_progress\n---\n## 用户原话\n隔离样本：查看进度详情。\n'),
    ]);
    const media = createMediaService({uploadRoot:path.join(runtime,'uploads')});
    const image = media.register(path.join(allowedRoot,'sample.png'));
    const audio = media.register(path.join(allowedRoot,'sample.wav'));
    const files = detailed => detailed ? [{type:'output_text',text:fixtureText},
      {type:'localImage',path:path.join(allowedRoot,'sample.png')},
      {type:'localAudio',path:path.join(allowedRoot,'sample.wav')},
    ] : [{type:'output_text',text:'隔离历史样本'}];
    const saveThread = async (root,thread,cwd,main = false) => put(root,`rollout-${at.slice(0,10)}-${thread}.jsonl`,[
      {timestamp:at,type:'session_meta',payload:{id:thread,cwd,timestamp:at,originator:'codex_cli_rs'}},
      visibleMessage({timestamp:at,payload:{role:'user',id:randomUUID(),content:[{type:'input_text',text:'读取隔离历史样本'}],internal_chat_message_metadata_passthrough:{turn_id:ids.turn}}}),
      visibleMessage({timestamp:at,payload:{role:'assistant',id:main ? ids.message : randomUUID(),phase:'final_answer',content:files(main),internal_chat_message_metadata_passthrough:{turn_id:ids.turn}}}),
    ].map(row=>JSON.stringify(row)).join('\n')+'\n');
    await Promise.all([
      saveThread(sessionRoot,ids.thread,projectRoot,true),saveThread(archivedRoot,ids.archive,projectRoot),
      saveThread(sessionRoot,ids.target,projectRoot),saveThread(sessionRoot,ids.taskThread,projectRoot),
      saveThread(sessionRoot,ids.employeeThread,employeeRoot),
    ]);
    const history = createJsonlConversationStore({onChange:()=>{},sessionRoot,projectRoot,projectRoots:[projectRoot,employeeRoot],registerMedia:media.register});
    cleanup.push(history.close);
    const conversations = {...history,
      getPanelHistoryInfo:thread=>history.getSessionResumeInfo(thread),
      async searchThreads(query,archived,signal) {
        const matches = new Set();
        for (const row of await history.listSessions('all',archived)) {
          signal?.throwIfAborted();
          const session = await history.findSession(row.threadId,'all');
          if (session?.messages.some(message=>message.text?.toLowerCase().includes(query.toLowerCase()))) matches.add(row.threadId);
        }
        return {matches,failed:0};
      },
    };
    const directory = {list:async () => ({projects:[
      {id:projectId,projectId,root:projectRoot,kind:'personal',name:'隔离项目',agentIds:[employeeId],
        conversations:[ids.thread,ids.target,ids.taskThread].map(threadId=>({threadId,projectId,cwd:projectRoot,title:'隔离历史会话'}))},
      {id:employeeProject,projectId:employeeProject,root:employeeRoot,kind:'employee',name:'隔离员工',employeeId,
        mainThreadId:ids.employeeThread,conversations:[{threadId:ids.employeeThread,projectId:employeeProject,main:true,title:'隔离员工主对话'}]},
    ]})};
    const usage = featureUsage(projectRoot);
    cleanup.push(usage.close);
    const events = projectEvents(projectRoot,usage);
    const museMessages = externalMessages(projectRoot,{directory:()=>directory,usage});
    if (museMessages.close) cleanup.push(museMessages.close);
    const employee = {id:employeeId,name:'隔离员工',projectRoot:employeeRoot,contextRoot:employeeRoot};
    const registry = {list:()=>[employee],require:id=>{
      if (id!==employeeId) throw Object.assign(Error('隔离员工不存在'),{statusCode:404});
      return employee;
    }};
    const growthFile = path.join(runtime,'employee-growth.json');
    await writeFile(growthFile,JSON.stringify({version:1,employees:{[employeeId]:{
      facts:[{id:randomUUID(),text:'隔离样本事实',status:'saved',createdAt:at}],
      proposals:[['rule','approved'],['skill','approved'],['rule','pending']].map(([kind,status],i)=>({
        id:i===2?ids.proposal:randomUUID(),kind,status,text:'隔离历史样本 · '+kind,source:'fixture',createdAt:at,
      })),
    }}}));
    const store = await createEmployeeGrowthStore({stateFile:growthFile,registry});
    cleanup.push(store.close);
    const employeeGrowth = createEmployeeGrowthService({registry,store,reviewer:{reviewTask:offline}});
    const employeeRuntime = {
      readSession:(id,options)=>{ registry.require(id); return conversations.findSession(ids.employeeThread,'all',options); },
      ownsThread:threadId=>threadId===ids.employeeThread,
      async getStatus(id) { return {employee:registry.require(id),threadId:ids.employeeThread,status:{active:false,phase:'idle'}}; },
    };
    const room = await createGroupRoomStore({stateFile:path.join(runtime,'fixture-room.json'),project:'隔离群',projectId,roomId:ids.room,agentDefinitions:[employee]});
    const roomDirectory = createGroupRoomDirectory({rooms:[room]});
    cleanup.push(roomDirectory.close);
    const roomMessage = await room.addMessage({authorId:actor.id,authorName:actor.name,text:fixtureText,attachments:[image,audio]});
    const artifacts = await createArtifactService({stateFile:path.join(runtime,'artifacts.json'),allowedRoot,projectId,media,broadcast:()=>{}});
    cleanup.push(artifacts.close);
    const publish = (relativePath,artifactId) => artifacts.publish({relativePath,artifactId,taskId:ids.task,createdByAgent:actor.id,createdByName:actor.name,workProjectId:projectId});
    const first = await publish('report.html');
    await publish('report-v2.html',first.id);
    const pdfArtifact = await publish('report.pdf');
    const draft = await createProjectPageDraft({projectRoot,request:'隔离工作样本：展示记录列表',creatorName:actor.name});
    const source = {kind:'assistant',projectId,actor,credentialId:'test-client',threadId:ids.thread,action:'repair_task_create',apply:false};
    const taskFile = path.join(runtime,'background-tasks.json');
    const task = {id:ids.task,kind:'delegation',background:true,agentId:employeeId,workProjectId:projectId,
      title:'隔离历史：修复建议',state:'completed',result:'隔离历史样本，仅供查看差异：\n- old\n+ new',source,
      runtime:{threadId:ids.taskThread,turnId:ids.turn,modelProviderId:'fixture-provider'},createdAt:at,updatedAt:at,
      progress:[{id:randomUUID(),phase:'external',text:'隔离历史阶段样本',actor,createdAt:at,artifactIds:[first.id]}]};
    await writeFile(taskFile,JSON.stringify({version:1,tasks:[task,{...task,id:ids.failedTask,state:'failed',error:'隔离历史失败样本',runtime:{},progress:[]}],
      deliveries:[{id:'result:'+ids.task,taskId:ids.task,state:'delivered',attempts:1},
        {id:'result:'+ids.failedTask,taskId:ids.failedTask,state:'failed',attempts:1,error:'隔离历史回传失败样本'}]}));
    const kernel = await createTaskKernel({stateFile:taskFile,runtime:{execute:offline,observe:offline},deliver:offline,deferStart:true});
    cleanup.push(kernel.close);
    const tasks = {tasks:kernel.list,recordAssistantProgress:kernel.recordProgress,taskById:kernel.get,deliveries:kernel.deliveries,cancelTask:kernel.cancel,reconcileTask:kernel.reconcile,retryDelivery:kernel.retryDelivery};
    await events.append(projectId,{tool:'fixture_history',state:'recorded',actor:actor.id,objectId:ids.task});
    const execution = {getStatus:()=>({active:false,phase:'idle'})};
    const authorizeAgentThread = async () => null;
    const readAutomations = async () => ({items:[],coverage:'local',warnings:[],checkedAt:at});
    const historyRoutes = createConversationHistoryRoutes({
      projectRoot,media,conversations,roomDirectory,museMessages,execution,employeeRuntime,authorizeAgentThread,
      sessionSource:()=>conversations,readOrdinarySession:conversations.findSession,
    });
    const panelRoutes = statusPanelRoute({projectRoot,conversations,employeeRuntime,agentTasks:tasks,readAutomations,authorizeAgentThread});
    const conversationRoutes = async (req,res,url) => {
      if (req.method!=='GET') return offline();
      return await panelRoutes(req,res,url) || await historyRoutes(req,res,url);
    };
    const {projects} = await directory.list();
    const projectActivityIndex = createProjectActivityIndex({
      projectDirectory:{get:id=>projects.find(row=>row.projectId===id)},conversations,roomDirectory,
      readEmployeeSessions:identity=>identity.conversations,excludeThread:employeeRuntime.ownsThread,
    });
    const modelDefaults = createModelDefaultsStore(path.join(runtime,'model-defaults.json'));
    const fushengUsage = createFushengUsageService({credentialsFile:path.join(runtime,'isolated-usage-account.json'),fetchImpl:offline});
    const sharedConfig = createCcSwitchConfigService({database:path.join(runtime,'fixture-cc-switch.db')});
    for (const name of ['隔离渠道 A','隔离渠道 B']) {
      await sharedConfig.save({name,model:'fixture-model',baseUrl:'https://provider.invalid',keyMode:'clear',reasoningEffort:'medium'});
    }
    const modelProviders = {
      sharedConfig,refreshShared:async()=>{},isInUse:()=>false,usesDefaultHome:()=>false,
      channelAvailability:()=>({available:false,reason:'隔离渠道禁止模型请求'}),
      refreshProviderModels:offline,
    };
    const imageSettings = createImageSettingsStore(path.join(runtime,'image-settings.json'));
    for (const name of ['隔离图片配置 A','隔离图片配置 B']) {
      await imageSettings.mutate({action:'save',revision:(await imageSettings.read()).revision,
        name,baseUrl:'https://images.invalid',model:'fixture-image'});
    }
    return {fixture:true,projectRoot,projectId,employeeProject,employeeId,ids:{...ids,draft:draft.id,roomMessage:roomMessage.id,html:first.id,pdf:pdfArtifact.id,image:image.id,audio:audio.id},close,
      directory,conversations,media,museMessages,usage,events,tasks,artifacts,roomDirectory,employeeGrowth,employeeRuntime,
      execution,conversationRoutes,projectActivityIndex,schedules:readAutomations,
      progressRoutes:createProgressRoutes({projectRoot,project:'隔离项目',directory}),
      managementRoutes:createManagementRoutes({projectRoot,project:'隔离项目',directory}),
      workspaceRoutes:createWorkspaceRoutes(projectRoot),
      modelDefaults,fushengUsage,modelProviders,imageSettings,
      channelRoutes:createModelChannelRoutes({projectRoot,modelProviders,fushengUsage,modelDefaults,fetchImpl:offline}),
      imageRoutes:createImageSettingsRoutes({projectRoot,store:imageSettings,fetchImpl:offline,createClient:offline}),
      connection:createCloudflareConnection({directory:runtime,authorize:offline,fetchImpl:offline}),
    };
  } catch (error) {
    try { await close(); } catch (cleanupError) { throw new AggregateError([error,cleanupError],'隔离目录创建和清理失败'); }
    throw error;
  }
}
