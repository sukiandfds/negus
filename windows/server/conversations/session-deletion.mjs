import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { indexVolumes, readRolloutHead } from './rollout-file.mjs';
import { matchesProjectRoot } from './project-path.mjs';
import { removeTransferredThread } from '../models/provider-transfer.mjs';


const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function refuse(message, stopTurnId) { throw Object.assign(Error(message), { statusCode:409, stopTurnId }); }

// Only addresses resolved by the server can reach the filesystem. Task and
// delivery ledgers remain audit records, not another source of live sessions.
export async function deletionStore({ projectRoot, sessionRoots = [], providers, routes, ready, save, owner, nativeId, publicByNative, models, readyStores }) {
  const root = path.join(projectRoot,'runtime');
  const markers = path.join(root,'deleted-conversations');
  await fs.mkdir(markers,{recursive:true});
  const deleted = new Set((await fs.readdir(markers)).filter(id => uuid.test(id)));
  const isDeleted = id => deleted.has(id);
  async function purge(id, indexes, check, listedHistory) {
    await ready();
    await models.waitForSwitch(id);
    const route = routes[id];
    if (!uuid.test(id) || deleted.has(id) || (publicByNative.has(id) && publicByNative.get(id)!==id)) refuse('对话不存在或已删除');
    if (route?.historySegments?.length || nativeId(id)!==id) refuse('该对话包含跨渠道关联历史，已保留');
    if (Object.values(routes).some(r => r.summary?.forkedFromId === id)) refuse('仍有关联分支，已保留');
    const provider = owner(id);
    if (!provider || provider === '..' || path.basename(provider)!==provider) refuse('对话来源异常');
    const fresh = readyStores.get(provider)?.isFreshSession?.(id);
    check();
    await providers.releaseSession(provider,id);
    const home = providers.homeFor(provider);
    const folders = new Map([['conversation-copies', path.join(root,'conversation-copies')],
      ...['sessions','archived_sessions'].map(dir=>[dir,path.resolve(home,dir)])].map(([kind, dir])=>[dir,{kind}]));
    for (const sessionRoot of sessionRoots) {
      const dir = path.resolve(sessionRoot);
      for (const [kind, candidate] of [['sessions',dir],['archived_sessions',path.join(path.dirname(dir),'archived_sessions')]]) {
        if (!folders.has(candidate)) folders.set(candidate,{kind,legacyRoot:dir});
      }
    }
    const files = [];
    const legacyFiles = [];
    for (const [dir, {kind, legacyRoot}] of folders) {
      if (!indexes.has(dir)) indexes.set(dir,indexVolumes(dir).catch(e=>{
        if(e.code==='ENOENT') return new Map();
        throw e;
      }));
      for (const file of (await indexes.get(dir)).get(id) || []) {
        const stat = await fs.lstat(file);
        if (!stat.isFile() || (legacyRoot && (stat.nlink !== 1 || await fs.realpath(file) !== file))) refuse('记录归属不一致，已保留');
        const header = JSON.parse(await readRolloutHead(file));
        if (header.type!=='session_meta' || header.payload?.id!==id) refuse('记录归属不一致，已保留');
        if (legacyRoot) {
          if (header.payload.session_id && header.payload.session_id !== id) refuse('记录归属不一致，已保留');
          legacyFiles.push({file, cwd:header.payload.cwd, archived:kind==='archived_sessions', stat, legacyRoot});
        }
        files.push(file);
      }
    }
    if (legacyFiles.length) {
      // The same native ID in two homes may be a shared copy, not two files we own.
      if (legacyFiles.length !== files.length || fresh || new Set(legacyFiles.map(f => f.legacyRoot)).size !== 1)
        refuse('对话在多个位置有记录，已保留');
      const history = await listedHistory();
      const matches = history.filter(row => row.threadId === id);
      if (matches.length !== 1 || history.some(row => row.forkedFromId === id)
          || legacyFiles.some(({cwd, archived}) => typeof cwd !== 'string' || !path.isAbsolute(cwd)
            || !matchesProjectRoot([matches[0]?.cwd].filter(Boolean), cwd) || archived !== Boolean(matches[0]?.archived))) {
        refuse('旧记录的项目、归档或共享关系未核实，已保留');
      }
    }
    if (!files.length && !fresh) refuse('未找到可核对的本机记录，已保留');
    if (route?.resumeInfo?.path && !files.includes(route.resumeInfo.path)) refuse('历史位置已变化，请刷新后重试');
    const shared = () => Object.entries(routes).some(([other, r]) => other !== id &&
      (r.nativeThreadId === id || r.crossProviderCopyFrom === id || r.summary?.forkedFromId === id ||
        files.includes(r.resumeInfo?.path) || r.historySegments?.some(s => s.threadId === id || files.includes(s.path))));
    const checkOwnership = () => {
      if (owner(id)!==provider || routes[id]!==route || shared()) refuse('对话或关联历史已变化，已保留');
    };
    checkOwnership();
    check();
    const staged = [];
    const marker = path.join(markers,id);
    let committed = false;
    try {
      for (const {file, stat} of legacyFiles) {
        const now = await fs.lstat(file);
        if (now.ino !== stat.ino || now.dev !== stat.dev || now.ctimeMs !== stat.ctimeMs || now.nlink !== 1) {
          refuse('旧记录已变化，请刷新后重试');
        }
      }
      for (const file of files) {
        const temp = file+'.removing-'+randomUUID();
        await fs.rename(file,temp);
        staged.push([file,temp]);
      }
      check();
      checkOwnership();
      await fs.writeFile(marker,'',{flag:'wx',mode:0o600});
      committed = true;
      deleted.add(id);
      delete routes[id];
      await save();
    } catch (error) {
      if (committed) {
        deleted.delete(id);
        if (route) routes[id]=route;
        await fs.rm(marker,{force:true});
      }
      for (const [file,temp] of staged) await fs.rename(temp,file);
      throw error;
    }
    readyStores.get(provider)?.forgetDeletedSession?.(id);
    for (const [file,temp] of staged) {
      await removeTransferredThread(file,id);
      await fs.unlink(temp);
    }
  }
  return {isDeleted,purge};
}

export async function deleteSessions(options, targets, stopTurnId, actor) {
  const {conversations,employeeProjectDirectory,authorizeAgentThread,execution,followUpQueue,agentTasks,artifacts,roomDirectory,publishThreadEvent}=options;
  const {projects}=await employeeProjectDirectory.list();
  const rows=new Map(projects.flatMap(p=>p.conversations.map(row=>[row.threadId,row])));
  if(targets.some(t=>!rows.has(t.threadId))) {
    for(const row of await conversations.listSessions('all',true)) if(!rows.has(row.threadId)) rows.set(row.threadId,row);
  }
  const results=[], indexes=new Map();
  let history;
  const listedHistory = () => history ??= Promise.all([false,true].map(archived =>
    conversations.listSessions('all',archived).then(rows=>rows.map(row=>({...row,archived}))))).then(rows=>rows.flat());
  for(const {threadId,conversationId} of targets) {
    try {
      const row=rows.get(threadId);
      if(!row || row.main || row.roomId || projects.some(p=>p.mainThreadId===threadId) ||
        roomDirectory?.threadIds?.().includes(threadId)) refuse('非独立对话或已移除');
      const binding=await authorizeAgentThread({threadId,conversationId});
      if(binding && binding.conversationKind!=='task') refuse('保留员工主对话和群聊');
      const check = (allowStop = false) => {
        const status = execution.getStatus(threadId);
        if (stopTurnId && status.turnId !== stopTurnId) refuse('轮次已变化，请重新核对');
        const guard = agentTasks.deletionGuard(threadId);
        if (guard.protected || artifacts.hasTaskArtifact(guard.ids)) refuse('关联群聊或成果，已保留');
        if (guard.pending) refuse('任务结果待回传');
        if (followUpQueue.list(threadId).length) refuse('有排队消息，请先处理队列');
        if (followUpQueue.isCompacting?.(threadId)) refuse('正在压缩上下文，请稍后重试');
        if (row.parentThreadId && execution.getStatus(row.parentThreadId).active) refuse('上级对话正在运行');
        if (options.submissionStore.deliveryForThread(threadId).some(e=>e.state==='pending')) refuse('有消息正在发送');
        if (status.active) {
          const task = targets.length === 1 && status.turnId && agentTasks.tasks().find(t=>
            ['assistant','delegation'].includes(t.kind) && t.runtime?.threadId===threadId &&
            t.runtime.turnId===status.turnId && t.state==='running' && !t.cancelRequested);
          if (allowStop && task) return task;
          refuse(task ? '后台任务仍在运行。停止后将永久删除这条对话。' : '当前轮次仍在执行，请先停止',task ? status.turnId : undefined);
        }
        if (guard.unfinished || (!stopTurnId && row.status?.active)) refuse('有关联任务未结束');
      };
      if (stopTurnId) {
        const task = check(true);
        if (!task) refuse('任务状态已变化，请重新核对');
        await agentTasks.cancelTask(task.id,{actor,expectedTurn:stopTurnId,suppressContinuation:true});
        const deadline = Date.now()+6000;
        while (execution.getStatus(threadId).active || agentTasks.deletionGuard(threadId).unfinished) {
          if (Date.now() >= deadline) refuse('已请求停止，任务尚未结束。请稍后重试删除');
          await new Promise(resolve=>setTimeout(resolve,150));
        }
      }
      await followUpQueue.withThreadLock(threadId,async()=>{
        check();
        await conversations.purge(threadId,indexes,check,listedHistory);
        options.museMessages.deleteHistory(threadId);
      });
      publishThreadEvent(threadId,{type:'sessions_changed',threadId});
      results.push({threadId,deleted:true});
    } catch(e) {
      results.push({threadId,deleted:false,stopTurnId:e.stopTurnId,error:conversations.isDeleted(threadId)?'对话已移除，底层记录清理异常':e.statusCode<500?e.message:'记录清理失败，请检查存储状态'});
    }
  }
  return {results,state:results.every(r=>r.deleted)?'completed':'failed'};
}
