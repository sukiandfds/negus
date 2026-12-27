import { invoke } from './invoke.mjs';
import { transferTarget } from './room-transfer.mjs';
import { messageFiles, registerMessageExports } from './file-tools.mjs';
import { assistantSource, conversationBinding, projectsFor } from './project-data.mjs';
import { groupService, postGroupMessage } from '../group-chat/sharing.mjs';
import { assistantRequestId } from '../tasks/assistant-work.mjs';
import { isInternalTaskResult, isVisibleTaskMessage, withMessageAuthor } from '../conversations/content-preview.mjs';
import { composeForwardedMessages } from '../conversation-forward/selection.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';
import { submissionIdOf } from '../conversations/message-identity.mjs';
import { executionNotices } from '../../../ui-feishu/shared/features/execution/model/notices.js';
import { modelSwitchNotice } from '../../../ui-feishu/shared/features/conversations/model/providerSwitchText.js';
import { presentConversationMessage } from '../media/heartbeat-text.mjs';
import { resolveConversationFile } from '../conversations/conversation-file.mjs';
import { readLinkedFileChunk } from './file-tools.mjs';
const messageFields = ['id','turnId','role','authorId','authorName','text','createdAt'];

async function readHistory(deps,p,threadId,options = {}) {
  const direct = p.employeeId && p.mainThreadId === threadId;
  const row = p.conversations.find(c => c.threadId === threadId);
  if (!row) throw denied();
  try {
    const session = await invoke(deps.conversationRoutes, '/api/session', {
      query:{...conversationBinding(p,row), ...options},
    });
    if (session.threadId !== threadId || (row.historyOwner && (session.cwd !== row.historyOwner.cwd
        || session.directoryProjectId !== row.historyOwner.projectId))) throw denied();
    const task = row.role === 'task' && row;
    const name = direct ? p.name : task?.agentName;
    const agentId = direct ? p.employeeId : task?.agentId;
    const messages = (session.messages || []).filter(isVisibleTaskMessage)
      .map(message => withMessageAuthor(message, name, agentId));
    return { ...session, messages };
  } catch (error) {
    if (error.statusCode !== 404 && (error.statusCode || !/no persisted turns|no rollout/i.test(error.message))) throw error;
  }
}

const workError = message => Object.assign(Error(message),{publicWorkError:true});
async function forward(deps,a,p,projects,ctx,approvedRevision) {
  const source = p.conversations.find(c=>c.threadId===a.thread);
  if (!source) throw denied();
  if (a.thread===a.targetThread) throw workError('请选择另一个目标对话');
  const {project:target,room,thread} = transferTarget(deps,projects,a);
  const project = target.projectId;
  const address = () => {
    if (thread) return [thread.threadId,thread.title,thread.conversationId];
    const {id,name,agentIds} = room.info();
    return [id,name,agentIds];
  };
  const operation = a.messages ? 'message_forward' : 'conversation_forward';
  let text, snapshot, digest;
  const protectedValues = [deps.workspaceToken,deps.secret].filter(Boolean);
  if (a.messages) {
    const session = await readHistory(deps,p,a.thread);
    const ids = new Set(a.messages);
    const selected = (session?.messages || []).filter(message=>ids.has(message.id));
    if (selected.length !== ids.size) throw workError('请从来源对话的 message_list 选择原消息编号，副本和原对话的编号不同');
    const title = source.main && p.employeeId ? p.name : source.title || p.name;
    const label = `${p.name || '对话'} / ${title} (${a.thread})`;
    const items = selected.map(message => ({ id:message.id, message }));
    text = composeForwardedMessages(label,items,ids).text;
    if (!text) throw workError('选中的消息没有可转发文字');
    if (text.length > (room ? 12000 : 32000)) throw workError('转发内容超过目标消息长度上限');
  } else {
    snapshot = await deps.conversationForward.transcript(a.thread);
    digest = snapshot.digest;
  }
  if (protectedValues.some(value=>(snapshot?.content || text).includes(value))) throw denied();
  const revision = () => assistantRequestId(text,digest,project,target.name,address());
  if (approvedRevision && revision() !== approvedRevision) throw denied();
  const assistant = assistantSource(target,ctx);
  const requestId = assistantRequestId(project,ctx.credentialId,operation,ctx.requestId);
  if (snapshot) {
    const result = await deps.conversationForward.forward({
      sourceThreadId:a.thread, targetThreadId:a.targetThread, requestId, snapshot, sender:assistant.actor.name,
      enqueue: input => {
        const [document] = input.attachments;
        return deps.museMessages.submit({project,thread:input.threadId,text:input.text,
          submissionId:input.submissionId,queued:true},ctx,deps,{
          name:document.name,mimeType:document.mimeType,sha256:digest,size:Buffer.byteLength(snapshot.content),upload:()=>document,
        });
      },
    });
    const {document, ...receipt} = result;
    return {...receipt,threadId:a.targetThread,file:document.id,files:[document.id]};
  }
  if (room) {
    const service = groupService(deps.multiAgentDirectory, room);
    const {message} = await postGroupMessage(room,service,{requestId,actor:assistant.actor,assistant,text});
    return {targetRoom:a.targetRoom,message:{id:message.id,authorName:message.authorName}};
  }
  return deps.museMessages.submit({project,thread:a.targetThread,text,submissionId:ctx.requestId},ctx,deps);
}

export async function executeForward(deps,plan) {
  const {projectId,params,actor,credentialId,callId,revision} = plan;
  const projects = await projectsFor(deps.directory);
  const project = projects.find(p=>p.projectId===projectId);
  if (!project) throw denied();
  return forward(deps,params,project,projects,{actor,credentialId,callId,requestId:callId},revision);
}

export function registerHistoryTools({ deps, register, select, id, thread, protectedValues, workError }) {
  const read = (p,t,options) => {
    thread(p,t);
    return readHistory(deps,p,t,options);
  };
  const target = {thread:id,targetProject:id.optional()};
  const run = (...args) => forward(deps,...args);
  register('message_forward','按时间顺序转发所选文字到其他对话或群',
    {...target,messages:z.array(id).min(1).max(100),targetThread:id.optional(),targetRoom:id.optional()},run,false,true);
  register('conversation_forward','生成 Markdown 快照并排队转发完整对话',
    {...target,targetThread:id},run,false,true);
  const detail = m => {
    const file = item => item?.id
      ? select(item,['id','name','mimeType','size','width','height','htmlPreview']) : null;
    const blocks = (m.blocks || []).flatMap(block => {
      if (block.type === 'markdown') return [select(block,['id','type','text'])];
      const media = file(block.file);
      return media ? [{...select(block,['id','type','alt','title']),file:media}] : [];
    });
    return {...select(m,[...messageFields,'phase','state','turnStatus','turnHasFinalAnswer','deliveryState','submissionId']), blocks,
      attachments:[...messageFiles(m).values()].map(file).filter(Boolean)};
  };
  const getMessage = async (p,a) => {
    let row = (await read(p,a.thread,{ messageId: a.message }))?.messages?.find(m=>m.id===a.message);
    if (!row) {
      const item = deps.followUpQueue?.list(a.thread).find(q=>q.id===a.message && !isInternalTaskResult(q.text));
      if (item) row = {...item,role:'user',authorName:item.authorName || '我'};
    }
    if (!row) throw workError('消息不存在或已删除');
    return row;
  };
  registerMessageExports({deps,register,id,getMessage,workError});
  register('message_get','用站内消息链接，或对话和消息编号读取正文、公开内容块与可读附件',{thread:id.optional(),message:id.optional(),link:z.string().min(1).max(8192).optional()},async(a,p)=>
    ({message:detail(await getMessage(p,a))}));
  const messageAddress = {thread:id,message:id};
  register('message_markdown_get','读取消息用于网页正文渲染的 Markdown，保留表格和代码围栏',
    messageAddress,async(a,p)=>{
      const row = await getMessage(p,a);
      const { message } = presentConversationMessage({ ...row,text:row.text || '' });
      return { messageId:row.id, format:'markdown', text:message.text,
        blocks:(message.blocks || []).filter(block=>block.type==='markdown').map(block=>select(block,['id','type','text'])) };
    });
  register('message_playback_get','查看原消息的音频或视频来源；本地文件用 message_file_get 原件及 file_read 读取',
    messageAddress,async(a,p)=>{
      const row = await getMessage(p,a);
      const media = new Map();
      for (const file of row.attachments || []) {
        const kind = /^(audio|video)\//u.exec(file.mimeType)?.[1];
        if (kind) media.set(file.id,{kind,...select(file,['id','name','mimeType','size']),available:!!deps.media.resolveMany([file.id]).length});
      }
      for (const block of row.blocks || []) {
        if (block.type !== 'audio' && block.type !== 'video') continue;
        const file = block.file;
        if (file?.id) media.set(file.id,{kind:block.type,...select(file,['id','name','mimeType','size']),available:!!deps.media.resolveMany([file.id]).length});
        else if (/^https:\/\//iu.test(block.source || '')) {
          const url = new URL(block.source);
          if (!url.username && !url.password && !url.search && !url.hash) media.set(block.id,{kind:block.type,id:block.id,source:url.href});
        }
      }
      return {messageId:row.id,media:[...media.values()]};
    });
  register('message_link_file_read','分段读取原消息实际引用且位于当前项目的文件', {
    ...messageAddress,href:z.string().min(1).max(8192),
    offset:z.int().nonnegative().default(0),size:z.int().min(1).max(65536).default(32768),
  },async(a,p)=>{
    if (!p.root) throw denied();
    const session = await read(p,a.thread);
    const file = await resolveConversationFile(session,a.message,a.href);
    return readLinkedFileChunk(file,p.root,a,protectedValues,workError);
  });
  register('turn_outputs','读取指定轮次的助手回复和可读产出',{thread:id,turn:id},async(a,p)=>{
    const session = await read(p,a.thread);
    const outputs = (session?.messages || []).filter(m=>(m.protocolTurnId || m.turnId)===a.turn && m.role==='assistant').map(detail);
    return {turnId:a.turn,outputs};
  });
  register('message_list','分页读取会话消息，可按原提交编号查仍在运行或已失败的消息',
    {thread:id,limit:z.number().int().min(1).max(100).default(30),cursor:z.string().max(2048).optional(),before:z.number().int().nonnegative().optional(),beforeMessageId:id.optional(),submissionId:id.optional()},async(a,p,_,ctx)=>{
    if (a.submissionId && ctx) a = {...a,submissionId:deps.museMessages.resolveSubmission(ctx.actor,p.projectId,a.thread,a.submissionId)};
    thread(p,a.thread);
    const status = deps.execution?.getStatus(a.thread);
    const attempts = deps.modelProviders?.executionRecords?.list(a.thread)
      .filter(r=>!r.taskId && deps.museMessages?.submission(a.thread,r.submissionId)?.state !== 'reverted') || [];
    const fields = ['code','model','modelProviderId','billingChannelId','turnId'];
    const visibleModelSwitch = message => modelSwitchNotice(message?.modelSwitch,
      message?.modelSwitchState || (message?.deliveryState === 'failed' ? 'failed' : undefined));
    const notices = new Set(executionNotices(status));
    const context = deps.contextManagement?.getStatus?.(a.thread);
    if (context?.phase === 'failed' && context.message) notices.add(context.message);
    if (status?.interruptionReason === 'serviceRestart' && status.label) notices.add(status.label);
    const failureFields = row => row?.state === 'failed' ? { state:'failed', error:row.reason,
      systemNotice:row.reason, failure:select(row,fields) } :
      {state:status?.active&&status.turnId===row.turnId?'running':'submitted'};
    const fromAttempt = row => ({id:row.submissionId,submissionId:row.submissionId,role:'user',authorName:'我',text:row.text,createdAt:row.createdAt,
      ...(row.attachments?.length ? { attachments:row.attachments } : {}),
      ...(row.turnId?{turnId:row.turnId}:{}),...(deps.museMessages?.actorFor(a.thread,row.submissionId)||{}),
      ...failureFields(row)});
    const session = await read(p,a.thread,a.submissionId ? {} : {limit:a.limit,before:a.before,beforeMessageId:a.beforeMessageId,cursor:a.cursor});
    const body=session?.messages||[];
    const replies=new Map(body.filter(m=>m.role==='assistant' && m.turnId && m.phase!=='commentary' && m.text?.trim()).map(m=>[m.turnId,m.id]));
    const bySubmission = new Map(attempts.map(r=>[r.submissionId,r]));
    const seen=new Set();
    const messages=body.map(m=>{
      const row=select(m,messageFields), submissionId=submissionIdOf(m);
      const attempt = bySubmission.get(submissionId);
      const modelNotice = visibleModelSwitch(m);
      if (modelNotice) notices.add(modelNotice);
      if (m.role === 'user' && submissionId) {
        seen.add(submissionId);
        row.submissionId = submissionId;
      }
      if (m.role === 'user' && submissionId && (attempt || deps.museMessages?.actorFor(a.thread,submissionId) || modelNotice)) {
        Object.assign(row,{submissionId,state:attempt?.state==='failed'?'failed':replies.has(m.turnId) || m.state==='completed'?'replied':m.state==='interrupted'?'interrupted':
          (status?.active && status.turnId && status.turnId===(attempt?.turnId || m.turnId) ? 'running' : 'submitted'),
          ...(attempt?.state==='failed'?{error:attempt.reason,systemNotice:modelNotice || attempt.reason,failure:select(attempt,fields)}:
            modelNotice ? {systemNotice:modelNotice} : {replyId:replies.get(m.turnId)})});
      }
      return row;
    });
    if(!a.cursor && !a.beforeMessageId && a.before===undefined)for(const q of deps.followUpQueue?.list?.(a.thread)||[]){
      const id=q.dispatchSubmissionId||q.submissionId;
      if(!seen.has(id) && !isInternalTaskResult(q.text))
        messages.push({id:q.id,submissionId:id,role:'user',authorId:q.authorId,authorName:q.authorName || '我',text:q.text,createdAt:q.createdAt,state:q.state,error:bySubmission.get(id)?.reason || q.error || undefined});
    }
    if(!a.cursor && !a.beforeMessageId && a.before===undefined) for(const attempt of attempts){
      if (seen.has(attempt.submissionId) || isInternalTaskResult(attempt.text || '')) continue;
      if (attempt.state !== 'failed' && (!status?.active || status.turnId!==attempt.turnId)) continue;
      if (attempt.state === 'failed' && attempt.submissionId !== a.submissionId) continue;
      messages.push(fromAttempt(attempt));
    }
    if (a.submissionId) {
      const submitted = messages.find(m=>m.submissionId===a.submissionId);
      return {messages:submitted ? messages.filter(m=>m===submitted || (submitted.turnId && m.turnId===submitted.turnId && m.role==='assistant')) : [],
        systemNotices:[...notices]};
    }
    return {messages,systemNotices:[...notices],pagination:select(session,['hasMore','nextBefore','nextCursor'])};
  });
  return getMessage;
}
