import { isReasoningEffort } from "../models/reasoning-efforts.mjs";
import { chatUrl } from '../conversations/links.mjs';
import { inheritedSettings } from './task-commands.mjs';
import { conversationBinding } from './project-data.mjs';
import { canSend } from './submission-access.mjs';
import { invoke } from './invoke.mjs';
import { modelCatalog } from '../models/model-catalog.mjs';
import { qualifyModel } from '../models/provider-sessions.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';
import { backgroundTaskRoute, modelDefaultsFromRoute } from '../tasks/model-policy.mjs';

export function providerModel({ model, modelProviderId }) {
  if (model.includes('::') && !model.startsWith(modelProviderId + '::'))
    throw Object.assign(Error('所选模型与渠道不匹配，请重新读取模型列表'), { statusCode: 400, publicWorkError: true });
  return qualifyModel(modelProviderId, model);
}

function modelSelectionResponse(selection) {
  const format = settings => {
    const prefix = settings?.modelProviderId + '::';
    return settings?.model?.startsWith(prefix)
      ? { ...settings, model:settings.model.slice(prefix.length) } : settings;
  };
  return { ...selection, current:format(selection.current), next:format(selection.next),
    lastSuccessfulSettings:format(selection.lastSuccessfulSettings) };
}

export function registerModelTools({ deps, register, select, id, workError, thread, conversations }) {
  const defaults = async (summaryOnly = false) => {
    const configured = await deps.modelDefaults?.read();
    if (summaryOnly || !deps.modelProviders) return { configured: configured || null, executionFallback: null };
    try { return { configured, executionFallback: modelDefaultsFromRoute(await backgroundTaskRoute(deps.modelProviders)) }; }
    catch { return { configured, executionFallback: null, fallbackStatus: 'unavailable' }; }
  };
  const meaning = 'isCurrent 表示 CC Switch 占用，codexInUse 表示 Codex 运行环境占用，isDefault 表示渠道内默认。Negus 默认看 defaults.configured，执行回退看 defaults.executionFallback。';
  register('model_list','渠道、数量、型号和新对话默认设置用 summary=true。查模型支持的思考档位用 summary=false 读取 models[].supportedReasoningEfforts。manualEfforts 仅为可手选的协议档位，非供应商声明。includeUnavailable 仅控制明细。',
    {includeUnavailable:z.boolean().optional(),summary:z.boolean().optional()},async a=>{
      const rows = await conversations.listModels();
      const settings = await defaults(a.summary);
      const {summary,models} = modelCatalog(rows,settings.configured,a.includeUnavailable);
      if (a.summary) return {summary};
      return {summary,meaning,defaults:settings,models:models.map(m=>({
        ...select(m,['id','model','modelProviderId','displayName','providerDisplayName','available','experimental','description','isDefault','contextWindow','inputModalities','manualEfforts']),
        supportedReasoningEfforts:(m.supportedReasoningEfforts || []).map(e=>select(e,['reasoningEffort','description']))}))};
    });
  if (deps.modelProviders?.channelAvailability) register('channel_list','查看渠道可用状态和停用原因（不读取余额或凭证）。'+meaning,{refresh:z.boolean().optional()},async a=>{
    const {channels,pricing}=await invoke(deps.channelRoutes,'/api/model-channels',{query:{refresh:a.refresh?'1':undefined}});
    return {pricing,meaning,defaults:await defaults(),channels:channels.map(row=>{
      const modelProviderId=row.owner==='shared'?'ccswitch_'+row.id:row.id;
      return {modelProviderId,...select(row,['name','owner','configured','model','multiplier','version','isCurrent',
          'switchable','priceRatio','priceGroup','ratioSource','reasoningEffort','codexInUse']),
        ...deps.modelProviders.channelAvailability(modelProviderId)};
    })};
  });
  if (deps.modelDefaults) register('model_defaults_get','读取与前端相同的已配置默认值及实际执行回退',{},()=>defaults());
  const selectionFor = async (p,t) => {
    if (p.employeeId && p.mainThreadId===t) return deps.employeeRuntime.getModelSelection(p.employeeId);
    const binding = deps.agentConversationStore?.findByRuntimeSession?.('codex',t);
    const agent = binding?.conversationKind==='group' && deps.roomDirectory?.get?.(binding.roomId)?.getAgent?.(binding.agentId);
    if (!agent || agent.threadId!==t) return conversations.getModelSelection(t);
    const pick = selection => ({model:selection.model||'',modelProviderId:selection.modelProviderId||'current',reasoningEffort:selection.reasoningEffort||''});
    const current=pick(agent);
    const stored=await conversations.getModelSelection(t,{modelProviderId:current.modelProviderId});
    return {threadId:t,current,next:pick(agent.pendingModelSettings||agent),lastSuccessfulSettings:stored?.lastSuccessfulSettings||null};
  };
  if (conversations.getModelSelection) register('conversation_model_get','读取对话的当前、下次以及最后成功的模型和渠道',{thread:id},async(a,p)=>{
    thread(p,a.thread);
    return modelSelectionResponse(await selectionFor(p,a.thread));
  });
  register('conversation_model_set','为会话选择模型、渠道及思考强度，按返回的 threadId 继续对话',
    {thread:id,model:id,modelProviderId:id,effort:id.optional()},async(a,p,_,ctx)=>{
      const target = thread(p,a.thread);
      if (!canSend(target)) throw denied();
      const selection = await invoke(deps.conversationRoutes,'/api/session/model',{
        externalActor:ctx.actor,
        modelChange:{callId:ctx.callId,actor:ctx.actor,credentialId:ctx.credentialId,project:p.projectId,title:target.title || ''},
        body:{...conversationBinding(p,target),model:providerModel(a),modelProviderId:a.modelProviderId,reasoningEffort:a.effort},
      });
      return modelSelectionResponse(selection);
    },false,true,{requestId:id.optional()});
  register('conversation_create','新建空对话可传 title，省略用默认标题。已有对话用 conversation_rename。沿用当前对话模型及强度传 inheritModel=true。外部 HTTP 无来源对话时请指定 model 和 modelProviderId。url 是完整站内链接，直接用于 Markdown，不补域名。',
    {title:z.string().trim().min(1).max(120).optional(),inheritModel:z.boolean().optional(),
      model:id.optional(),modelProviderId:id.optional(),effort:z.string().refine(isReasoningEffort).optional()},async(a,p,_,ctx)=>{
      if (!p.root) throw workError('项目缺少工作目录，请先配置项目目录');
      const route = { ...await inheritedSettings(deps,ctx,a), ...a };
      const model = route.model && route.modelProviderId ? providerModel(route) : route.model;
      const session = await invoke(deps.conversationRoutes,'/api/session',{creationCallId:ctx.callId,
        externalActor:ctx.actor,body:{model,title:a.title,projectRoot:p.root,projectId:p.projectId,
          modelProviderId:route.modelProviderId,reasoningEffort:a.effort || route.reasoningEffort},
      });
      return {...select(session,['threadId','title','createdBy','creatorName','archived','reasoningEffort']),projectId:p.projectId,
        url:chatUrl(session),model:route.model || session.model,modelProviderId:route.modelProviderId || session.modelProviderId || session.modelProvider};
    },false,true,{requestId:id.optional()});
}
