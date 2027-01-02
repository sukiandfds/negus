import { readDirectory } from '../../../scripts/devices/directory.mjs';
import { providerModel } from './model-tools.mjs';
import { publicSource } from './public-source.mjs';
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readIntelligenceEfficiency } from '../../../ui-feishu/shared/features/intelligence-efficiency/data/intelligenceEfficiencyApi.mjs';
import { nativeCommand } from '../computer-control/computer-tools.mjs';
import { helperPath } from '../computer-control/runtime.mjs';
import { readJsonFile } from '../persistence/json-file.mjs';
import { saveModelDefaults } from '../models/model-channels.mjs';
import { isReasoningEffort } from '../models/reasoning-efforts.mjs';
import { invoke } from './invoke.mjs';

const exec = promisify(execFile);

async function diagnostics(events, project, after, actor) {
  const abnormal = e => ['denied','failed','interrupted'].includes(e.state);
  if (typeof actor !== 'string' || !actor.trim()) {
    const page = await events.list(project, after);
    return {next:page.next, entries:page.events.filter(abnormal)};
  }
  // Keep independent positions so equal timestamps and later appends never skip a row.
  let projectId = after, accessId;
  if (after?.startsWith('d:')) {
    const parts = after.split(':');
    if (parts.length !== 3 || !parts[2]) throw Error('活动游标无效');
    try {
      projectId = decodeURIComponent(parts[1]) || undefined;
      accessId = decodeURIComponent(parts[2]);
    } catch {
      throw Error('活动游标无效');
    }
  }
  const {events:rows} = await events.list(project, projectId);
  const access = (await events.history('@access')).filter(e => e.actor === actor && e.state === 'denied');
  let j = accessId ? access.findIndex(e => e.id === accessId) + 1 : 0;
  if (accessId && !j) throw Error('活动游标无效');
  const entries = [];
  let i = 0;
  for (let n = 0; n < 100 && (rows[i] || access[j]); n++) {
    if (access[j] && (!rows[i] || access[j].at < rows[i].at)) {
      const {id, callId, tool, state, at} = access[j++];
      accessId = id;
      entries.push({id, project:'@access', actor, callId, tool, state, at});
    } else {
      const row = rows[i++];
      projectId = row.id;
      if (abnormal(row)) entries.push(row);
    }
  }
  const next = accessId
    ? `d:${encodeURIComponent(projectId || '')}:${encodeURIComponent(accessId)}`
    : projectId || null;
  return {next, entries};
}

export function registerSystemTools({ deps, register, id, select, workError }) {
  const { projectRoot, events, device, modelProviders, modelDefaults, channelRoutes, imageRoutes, conversationRoutes } = deps;
  const admin = (name,description,schema,run,write=false) => register(name,description,schema,run,false,write);
  register('usage_credentials_status','查看用量账号是否已配置和用户编号；保存账号由本人办理',{},
    () => deps.fushengUsage.credentialStatus());
  register('public_source_read','读取公开 HTTPS 文本，使用无查询参数的公开页面地址',{publicRef:z.url().max(2048)},publicSource);
  register('system_status','查看服务和页面运行状态',{},async()=>({
    device:select(device,['name','startedAt']),health:'ready',version:await deps.readWebVersion(),
  }));
  admin('web_update','通知已连接网页检查最新版，沿用网页空闲刷新规则',{},async()=>{
    const {buildId}=await deps.readWebVersion();
    return {buildId,state:'accepted'};
  },true);
  register('thread_residency','查看本项目已载入内存的对话',{},async(_,p)=>{
    const allowed = new Set(p.conversations.map(c=>c.threadId));
    return {threadIds:(await deps.readLoadedThreads()).filter(id=>allowed.has(id))};
  });
  register('events_read','从上次游标继续读取项目活动',{after:id.optional(),limit:z.int().min(1).max(100).default(50)},
    (a,p)=>events.list(p.projectId,a.after,a.limit));
  register('diagnostics_list','查看项目调用异常、任务失败和本人的访问拒绝',{after:id.optional()},
    (a,p,_,ctx)=>diagnostics(events,p.projectId,a.after,ctx?.actor));
  register('model_benchmark_list','读取 Codex Radar 公开评分、时间和成本',{},readIntelligenceEfficiency);
  admin('model_defaults_set','选择已配置渠道中的默认模型',{modelProviderId:id,model:id,effort:id.optional()},
    a=>saveModelDefaults(modelProviders,modelDefaults,{
      providerId:a.modelProviderId,model:providerModel(a),effort:a.effort,
    }),true);
  admin('channel_probe','从已有供应商刷新模型目录',{modelProviderId:id},async a=>{
    const result=await modelProviders.refreshProviderModels(a.modelProviderId);
    return {modelProviderId:a.modelProviderId,count:result.count};
  },true);
  const channel = '/api/model-channels';
  admin('channel_network','读取或设置配置的连接方式和最近请求结果',
    {modelProviderId:id,mode:z.enum(['direct','proxy']).optional()},
    a=>invoke(channelRoutes,channel,{body:{action:'network',modelProviderId:a.modelProviderId,mode:a.mode}}),true);
  const sharedId = id.regex(/^ccswitch_.+/);
  admin('channel_catalog_refresh','刷新指定或全部已连接渠道的模型目录',{modelProviderId:id.optional()},async a=>{
    const {results}=await invoke(channelRoutes,channel+'/catalog',{body:{action:'refresh',providerId:a.modelProviderId}});
    return {results:results.map(row=>({
      ...select(row,['id','name','owner','count','protected','error']),failed:!!row.error,
    }))};
  },true);
  for (const action of ['discover','test']) {
    admin('channel_'+action,action==='test'?'用已有渠道测试模型回复':'查询已有渠道可用的模型及推理强度',
      {modelProviderId:sharedId,...(action==='test' && {model:id})},async a=>{
        const entries=await modelProviders.sharedConfig.list(undefined,{force:true});
        const entry=entries.find(e=>'ccswitch_'+e.id===a.modelProviderId);
        if (!entry?.configured) throw workError('请选择已配置的共享渠道');
        return invoke(channelRoutes,channel,{body:{action,id:entry.id,baseUrl:entry.baseUrl,keyMode:'keep',model:a.model}});
      },true);
  }
  admin('channel_create','新建共享模型渠道，凭据由调用端安全传入，禁止在聊天中粘贴密钥',{
    name:z.string().trim().min(1).max(160),baseUrl:z.string().trim().url(),model:id,
    apiKey:z.string().trim().min(1).max(4096).optional(),effort:z.string().refine(isReasoningEffort).optional(),
  },async a=>{
    const result=await invoke(channelRoutes,channel,{body:{action:'save',name:a.name,baseUrl:a.baseUrl,
      model:a.model,reasoningEffort:a.effort,apiKey:a.apiKey,keyMode:a.apiKey?'replace':'clear'}});
    return {...select(result,['id','version','syncFailed']),modelProviderId:'ccswitch_'+result.id};
  },true);
  admin('channel_model_set','按 channel_list 中的版本修改渠道默认模型',
    {modelProviderId:sharedId,version:id,model:id,effort:z.string().refine(isReasoningEffort).optional()},a=>invoke(channelRoutes,channel,{
      body:{action:'saveDefaultModel',id:a.modelProviderId.slice(9),model:a.model,reasoningEffort:a.effort,expectedVersion:a.version},
    }),true);
  admin('channel_label_set','按 channel_list 中的版本仅修改非在用共享渠道的名称',{
    modelProviderId:id,version:id,label:z.string().trim().min(1).max(160),
  },a=>invoke(channelRoutes,channel,{body:{action:'rename',id:a.modelProviderId.replace(/^ccswitch_/u,''),
    name:a.label,expectedVersion:a.version}}),true);

  for (const [kind,resource] of [['skill','skills'],['experiment','experiments']]) {
    const route='/api/codex/'+resource;
    const schema={provider:id.optional()};
    const isSkill = kind === 'skill';
    const list=a=>invoke(conversationRoutes,route,{query:{provider:a.provider,refresh:a.refresh?'1':undefined}});
    const visible=rows=>rows.items.map(row=>select(row,['name','description','displayName','enabled','panelVisible','stage']));
    admin('codex_'+kind+'_list',isSkill?'列出原生技能及技能面板显示状态':'列出原生 Beta 功能',{...schema,refresh:z.boolean().optional()},async a=>{
      const rows=await list(a);
      return {items:visible(rows),errors:rows.errors};
    });
    admin('codex_'+kind+'_set',isSkill?'按唯一名称设置助手可用或技能面板显示':'启停原生 Beta 功能',
      {...schema,name:id,...(isSkill?{enabled:z.boolean().optional(),panelVisible:z.boolean().optional()}:{enabled:z.boolean()})},async a=>{
        if (isSkill && a.enabled === undefined && a.panelVisible === undefined)
          throw workError('请指定助手可用或技能面板显示');
        const matches=(await list(a)).items.filter(r=>r.name===a.name);
        if (matches.length!==1) throw workError('请指定目录内唯一名称');
        const body={name:a.name,...(isSkill && {path:matches[0].path}),
          ...(a.enabled !== undefined && {enabled:a.enabled}),
          ...(isSkill && a.panelVisible !== undefined && {panelVisible:a.panelVisible})};
        const rows=await invoke(conversationRoutes,route,{query:{provider:a.provider},body});
        return {item:visible(rows).find(r=>r.name===a.name)};
      },true);
  }
  const imageSettings='/api/settings/image-generation';
  const imageList=data=>({revision:data.revision,defaultId:data.defaultId,
    configurations:data.configurations.map(item=>select(item,['id','name','model','quality','hasGroupKey','hasUserKey']))});
  admin('image_config_list','读取图片模型配置与默认项',{},async()=>imageList(await invoke(imageRoutes,imageSettings)));
  admin('image_config_select','选择已有图片供应商',{id,revision:id},async a=>imageList(
    await invoke(imageRoutes,imageSettings,{body:{action:'default',id:a.id,revision:a.revision}})),true);
  admin('image_config_update','增改图片配置或复制公开设置；凭证由本人配置',{
    id:id.optional(),sourceId:id.optional(),revision:id,activate:z.boolean().optional(),name:id.optional(),model:id.optional(),quality:z.enum(['','auto','low','medium','high','xhigh','max']).optional(),baseUrl:z.url().max(2048).optional(),
  },async a=>{
    if (a.id && a.sourceId) throw workError('修改和复制请只指定一种目标');
    if (a.id && a.baseUrl) throw workError('更新已有配置的连接地址请由本人办理');
    if (a.quality === undefined && !a.name && !a.model && !a.sourceId) throw workError('请填写名称、模型或默认质量');
    return imageList(await invoke(imageRoutes,imageSettings,{body:{
      action:'save',id:a.id,sourceId:a.sourceId,revision:a.revision,activate:a.activate,name:a.name,model:a.model,quality:a.quality,baseUrl:a.baseUrl,
      ...(!a.id && {groupKeyMode:'clear',userKeyMode:'clear',userId:''}),
    }}));
  },true);
  admin('image_config_probe','用已配置的连接查询图片模型或测试出图',{id,mode:z.enum(['discover','test'])},
    a=>invoke(imageRoutes,imageSettings,{body:{action:a.mode,id:a.id,groupKeyMode:'keep'}}),true);
  const { connection } = deps;
  admin('connection_status','读取 Cloudflare 连接状态',{},()=>connection.status());
  admin('connection_test','测试已连接的 Cloudflare 账号',{},async()=>{
    if (!(await connection.status()).connected) throw workError('请在 Negus 设置中先连接 Cloudflare 账号');
    const {tools}=await connection.tools();
    return {ok:true,toolCount:tools.length};
  },true);
  admin('cloud_resource_list','只读列举已连接账户的指定资源',{kind:z.enum(['accounts','workers','d1','kv','r2'])},async a=>{
    if (!(await connection.status()).connected) return {connected:false,resources:[]};
    const names={accounts:'accounts_list',workers:'workers_list',d1:'d1_databases_list',kv:'kv_namespaces_list',r2:'r2_buckets_list'};
    const name=names[a.kind];
    if (!(await connection.tools()).tools.some(t=>t.name===name)) throw workError('已连接的云服务没有提供该只读列表');
    const response=await connection.call({name,arguments:{}});
    if (response.isError) throw workError('云资源读取失败');
    const payload=response.structuredContent || JSON.parse(response.content[0].text);
    const rows=Array.isArray(payload)?payload:payload.result || payload[a.kind];
    if (!Array.isArray(rows)) throw workError('服务未返回资源列表');
    return {connected:true,resources:rows.map(v=>select(v,['id','name','title','created_on','modified_on']))};
  });
  admin('computer_capabilities','检查本机自动化组件与权限，按需读取',{},async()=>{
    if (!existsSync(helperPath)) return {installed:false};
    return {installed:true, permissions:await (deps.computerCommand ?? nativeCommand)(['permissions'])};
  });
  register('device_list','查看设备、在线状态和入口，可按设备标识打开对应链接', {
    device: z.string().optional(),
  }, async ({device: selected}) => {
    const state = await readJsonFile(path.join(projectRoot, 'runtime/negus-tunnel.json'), {});
    const origin = process.env.NEGUS_DEVICE_ORIGIN || (state.hostname && 'https://' + state.hostname);
    if (!origin) throw workError('请先配置设备公网入口');
    const direct = !process.env.NEGUS_DEVICE_ORIGIN && !state.deviceId;
    return readDirectory(origin, selected, direct ? device?.id : undefined);
  });
  admin('ingress_status','读取本实例公网入口和连接进程状态',{},async()=>{
    const state=await readJsonFile(path.join(projectRoot,'runtime/negus-tunnel.json'),{});
    let running=false;
    if (Number.isSafeInteger(state.pid) && state.pid>1) {
      try { process.kill(state.pid,0);running=true; } catch {}
    }
    return {configured:!!state.hostname,running};
  });
  register('repository_get','查看项目工作区的分支和最近提交',{limit:z.int().min(1).max(50).default(10)},async(a,p)=>{
    if (!p.root || p.employeeId || !existsSync(path.join(p.root,'.git'))) return {repository:false};
    const git=async args=>(await exec('git',['--no-pager','-C',p.root,...args],{timeout:5000})).stdout.trim();
    const branch=await git(['branch','--show-current']);
    const log=await git(['log','--no-show-signature','-n',String(a.limit),'--format=%H%x09%aI%x09%s']);
    return {repository:true,branch,commits:log.split('\n').filter(Boolean).map(line=>{
      const [revision,date,...title]=line.split('\t');
      return {revision,date,title:title.join(' ')};
    })};
  });
}
