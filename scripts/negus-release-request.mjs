import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { reviewedScope, withReviewedSource, sourceInventory, sourceVersion } from './negus-reviewed-source.mjs';
import { fileURLToPath } from 'node:url';
import { root, runtime, readJson, writeJson, withLock, config, http, maintenanceKey, alive } from './negus-service-common.mjs';
import { prepareRelease, runReleaseJob } from './negus-supervisor.mjs';
import { runFrontendRelease, validateBuild } from './negus-frontend.mjs';

const directory = path.join(runtime, 'release-requests');
const ledgerFile = path.join(process.env.NEGUS_UI_STATE_ROOT || path.join(runtime, 'ui-feishu'), 'employee-tasks/tasks.json');
const key = id => { if (!/^[a-zA-Z0-9_-]{1,100}$/u.test(id || '')) throw Error('无效任务编号'); return id; };
const requestFile = id => path.join(directory, 'origins', key(id) + '.json');
const batchFile = version => path.join(directory, 'jobs', key(version) + '.json');
const ledger = async () => (await readJson(ledgerFile, {tasks:[]})).tasks;
const entries = async sub => {
  try { return await Promise.all((await fs.readdir(path.join(directory, sub))).filter(n => n.endsWith('.json')).map(n => readJson(path.join(directory, sub, n)))); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
};
export async function workspace() { return (await reviewedScope()).scope; }
const requireReview = (manifest,scope) => {
  if (manifest.risk === 'low' && scope.files.some(f=> /^(scripts\/negus-|ui-feishu\/(kernel|shared)\/|windows\/server\/(http\/maintenance-gate|request-handler|execution-tracker|background-tasks\/))/u.test(f))) throw Error('整包含共用入口，须独立审核');
  if (manifest.target === 'frontend' && scope.files.some(f => /^(windows\/(server|scripts)\/|scripts\/|employees\/|ui-feishu\/(server|kernel)\/|(?:package(?:-lock)?\.json|pnpm-lock\.yaml)$)/u.test(f))) throw Error('整包含后端文件，须按后端范围核对');
};
const verify = async version => {
  if ((await workspace()).version !== version) throw Object.assign(Error('工作区已变化；按完整 develop 重新核对'),{deferred:true});
};
async function review(manifest, task, tasks, scope) {
  if (!manifest || manifest.version !== scope.version || manifest.head !== scope.head || !Array.isArray(manifest.files) ||
      JSON.stringify([...manifest.files].sort()) !== JSON.stringify(scope.files) || !manifest.evidence?.trim() ||
      manifest.pending !== false || !['frontend','backend'].includes(manifest.target)) throw Error('整包版本、文件清单、定向验收或待审状态不符');
  requireReview(manifest,scope);
  if (manifest.risk === 'independent') {
    const reviewer = tasks.find(t=>t.id === manifest.reviewTaskId);
    if (!reviewer?.agentId || reviewer.agentId === task.agentId || reviewer.state !== 'completed' ||
        !reviewer.result?.split(/\r?\n/u).some(line=>line.trim() === '发布审核通过 '+scope.version)) throw Error('缺少对应完整版本的独立审核通过记录');
  } else if (manifest.risk !== 'low') throw Error('核心、共用或反复问题须独立审核');
}
export async function submit(id, manifest) {
  const tasks = await ledger(), task = tasks.find(t=>t.id === id);
  if (!task?.source?.threadId || !task.agentId || task.kind === 'external' || (task.kind === 'followup' && !task.assistantFollowup) ||
      task.cancelRequested || task.state !== 'running') throw Error('申请须来自正在执行且有原处回传的员工任务');
  const scope = await workspace();
  await review(manifest, task, tasks, scope);
  const previous = await readJson(batchFile(scope.version));
  if (previous && terminal.has(previous.phase)) {
    if (previous.phase !== 'verified') throw Error('同版作业已经结束：'+previous.phase+'；核对原因后再申请');
    const actual = await production.live(previous);
    if (previous.target !== manifest.target || actual.buildId !== previous.actual.buildId || actual.releaseId !== previous.actual.releaseId) throw Error('同版历史作业不对应当前运行版本，须重新核对');
  }
  const record = {taskId:id, threadId:task.source.threadId, head:scope.head, version:scope.version, target:manifest.target, evidence:manifest.evidence, risk:manifest.risk,
    reviewTaskId:manifest.reviewTaskId, registeredAt:new Date().toISOString()};
  // Publish an entire immutable origin record in one step. Independent applicants never contend.
  const dest = requestFile(id);
  await fs.mkdir(path.dirname(dest),{recursive:true});
  const tmp = dest+'.'+randomUUID()+'.tmp';
  try {
    const handle = await fs.open(tmp,'wx',0o600);
    try { await handle.writeFile(JSON.stringify(record)); await handle.sync(); } finally { await handle.close(); }
    try { await fs.link(tmp,dest); }
    catch(e) { if(e.code !== 'EEXIST') throw e; const old = await readJson(dest); if(old.version !== record.version || old.target !== record.target) throw Error('本任务已有其他版本的申请'); }
    const parent = await fs.open(path.dirname(dest),'r');
    try { await parent.sync(); } finally { await parent.close(); }
  } finally { await fs.rm(tmp,{force:true}); }
  return {state:'registered', taskId:id, version:scope.version};
}
export async function releaseBlocker(cfg) {
  const r = await http(cfg,'/api/maintenance',{key:await maintenanceKey()});
  if (r.status !== 200 || r.body?.root !== root || r.body?.pid !== cfg.state?.pid || r.body?.protocol !== 1 || typeof r.body.busy !== 'boolean') throw Error('维护门禁未确认服务身份或忙闲状态：HTTP '+r.status);
  if (r.body.draining || r.body.held) return '维护门禁已关闭';
  if (!r.body.taskPause && r.body.busy) return '首次切换须等旧版门禁空闲：'+(r.body.blockers || ['服务正在处理工作']).join(', ');
  const blockers = r.body.taskPause && Array.isArray(r.body.autoBlockers)
    ? r.body.autoBlockers : r.body.busy ? r.body.blockers || ['服务正在处理工作'] : [];
  return blockers.length ? '等待空闲：'+blockers.join(', ') : '';
}
const existingJob = async () => {
  const job = await readJson(path.join(runtime,'negus-restart-job.json'));
  return job && !['failed','completed'].includes(job.phase) ? job : null;
};
const production = {
  inspect:workspace, tasks:ledger,
  busy:async () => releaseBlocker(await config()), existing:existingJob,
  run: (batch, mark) => withReviewedSource(batch.version, async (fixedRoot,source,baseline) => {
    const cfg = await config();
    const guard = async () => verify(batch.version);
    if(batch.target === 'frontend') {
      const r = await runFrontendRelease(cfg,'restart',async version => {
        await guard(); const reason = await releaseBlocker(cfg); if(reason) throw Object.assign(Error(reason),{deferred:true});
        await mark({phase:'publishing', expectedBuild:version.buildId});
      },fixedRoot,source,(fallbackBuild,failure)=>mark({phase:'rolling-back',fallbackBuild,failure}));
      return {buildId:r.version?.buildId, outcome:r.state, reason:r.reason,actual:r.actual};
    }
    const prepared = await prepareRelease(undefined,{fixedRoot,source}); // Never consume a manually prepared or stale candidate.
    await guard();
    const expected = await validateBuild(path.join(prepared.candidate.directory,'ui-feishu/dist'));
    await mark({phase:'waiting-idle', candidate:prepared.candidate.id, expectedBuild:expected.buildId});
    const job = {...prepared,id:batch.id,workerPid:process.pid,expectedPid:cfg.state?.pid || null,handoff:false};
    try {
      const r = await runReleaseJob(job,{beforeStop:async () => {
        // The admission lease is closed here; /api/version would (correctly) return 503.
        // Ownership/PID and the exclusive service lock already pin the checked running release.
        if(sourceVersion(baseline,await sourceInventory())!==batch.version) throw Object.assign(Error('停止前工作区已变化；重新核对整包'),{deferred:true});
      }, progress:mark, deferBusy:true});
      return {buildId:r.buildId,releaseId:r.releaseId,outcome:r.state};
    } catch(e) {
      await writeJson(path.join(runtime,'negus-restart-job.json'),{...job,phase:'failed',message:e.message});
      throw e;
    }
  }),
  async live(batch) {
    const cfg = await config(), r = await http(cfg,'/api/version');
    if(r.status !== 200 || !r.body?.buildId) throw Error('运行版本读取失败：HTTP '+r.status);
    const active = (await readJson(path.join(runtime,'negus-release-state.json')))?.active;
    if(batch.target === 'backend' && (!active || cfg.state?.entryScript !== active.entryScript || !alive(cfg.state.pid))) throw Error('当前后端进程与活动快照不符');
    return {buildId:r.body.buildId,releaseId:active?.id};
  }
};
const terminal = new Set(['verified','failed','rolled-back','rollback-failed']);
const ended = new Set(['completed','interrupted','failed']);
export async function advance(deps = production) {
  const origins = await entries('origins');
  if(!origins.length) return;
  await withLock('negus-release-coordinator', async () => {
    const tasks = await deps.tasks();
    for(const version of new Set(origins.map(r=>r.version))) {
      const requests = origins.filter(r=>r.version === version);
      const file = batchFile(version);
      const batch = await readJson(file) || {version,id:randomUUID(),phase:'queued',attempts:0};
      if(terminal.has(batch.phase)) continue;
      const mark = async patch => {
        Object.assign(batch,patch,{updatedAt:new Date().toISOString()});
        await writeJson(file,batch);
      };
      const wait = reason => mark({phase:'waiting',reason});
      const verifyLive = async () => {
        const actual = await deps.live(batch);
        if(actual.buildId !== batch.expectedBuild || (batch.candidate && actual.releaseId !== batch.candidate)) throw Error('实际运行版本与本次候选不符');
        await mark({phase:'verified', actual, reason:'已核对运行版本'});
      };
      try {
        // A previous worker may have died after publication. Only reconcile, never replay.
        if(batch.started) {
          if(batch.phase==='rolling-back' && batch.target==='frontend') {
            const actual=await deps.live(batch).catch(()=>null);
            const restored=actual?.buildId===batch.fallbackBuild;
            await mark({phase:restored?'rolled-back':'rollback-failed',actual,reason:restored?'发布失败，已回退':'发布失败，回退失败：运行版本与回退目标不符'});
            continue;
          }
          if (!batch.expectedBuild && batch.phase === 'preparing' && batch.attempts < 3) {
            await mark({phase:'waiting',started:false,reason:'准备中断；尚未开始发布，下次重新核对'});
            continue;
          }
          if (!batch.expectedBuild) throw Error('作业中断；需核对后重试');
          if (batch.outcome === 'rolled-back') {
            await mark({phase:'rolled-back',actual:await deps.live(batch),reason:'候选启动失败，已回退'}); continue;
          }
          await verifyLive(); continue;
        }
        if(requests.some(r=>!tasks.find(t=>t.id === r.taskId))) { await wait('申请对应的原任务账本缺失'); continue; }
        if(requests.some(r=>!ended.has(tasks.find(t=>t.id === r.taskId).state))) { await wait('等待发起任务结束'); continue; }
        if(requests.some(r=>tasks.find(t=>t.id === r.taskId).state !== 'completed')) { await wait('发起任务中断或失败，需核对'); continue; }
        if((await deps.inspect()).version !== version) { await wait('工作区已变化；须重新核对整包'); continue; }
        if(new Set(requests.map(r=>r.target)).size !== 1) { await wait('同版申请的发布范围不一致'); continue; }
        const existing = await deps.existing();
        if(existing) { await wait('已有维护作业 '+existing.id+'：'+existing.phase); continue; }
        const busy = await deps.busy();
        if(busy) { await wait(busy); continue; }
        await withLock('negus-restart-schedule', () => withLock('negus-service-operation',async () => {
          if(await deps.existing()) { await wait('已有维护作业；下轮核对'); return; }
          const reason = await deps.busy();
          if(reason || (await deps.inspect()).version !== version) { await wait(reason || '工作区已变化；须重新核对整包'); return; }
          await mark({phase:'preparing',target:requests[0].target,attempts:batch.attempts+1,started:true,reason:''});
          const result = await deps.run(batch,mark);
          if(['rolled-back','rollback-failed'].includes(result.outcome)) {
            await mark({phase:result.outcome, outcome:result.outcome, actual:result.actual || await deps.live(batch),reason:result.reason || '候选启动失败，已回退'}); return;
          }
          if(!['started','published'].includes(result.outcome)) throw Error('维护作业未成功：'+result.outcome);
          await verifyLive();
        }));
      } catch(e) {
        if(e.deferred) await mark({phase:'waiting',started:false,candidate:null,expectedBuild:null,reason:e.message});
        else if(!batch.started) await wait(e.message);
        else if(batch.phase === 'preparing' && !batch.expectedBuild && batch.attempts < 3) await mark({phase:'waiting',started:false,reason:'准备失败，下次重试：'+e.message});
        else await mark({phase:'failed', reason:e.message, actual:await deps.live(batch).catch(()=>null)});
      }
    }
  });
}
async function recheck(id, manifest) {
  return withLock('negus-release-coordinator',async () => {
    const req = await readJson(requestFile(id));
    if(!req) throw Error('缺少原发布申请');
    const prior = await readJson(batchFile(req.version));
    if(prior?.started || (prior && terminal.has(prior.phase))) throw Error('已有执行或终态；先核对原作业');
    const scope=await workspace(), tasks=await ledger(), task=tasks.find(t=>t.id===id);
    if(!task || task.source?.threadId !== req.threadId || task.state !== 'completed') throw Error('须核对已结束原任务与回传地址');
    if(req.risk === 'independent' && manifest.risk !== req.risk) throw Error('原申请要求独立审核');
    await review(manifest,task,tasks,scope);
    const target = await readJson(batchFile(scope.version));
    if(target?.started) {
      if(target.phase !== 'verified' || manifest.target !== target.target) throw Error('目标版本已有执行记录，请核对实际版本');
      const actual=await production.live(target);
      if(actual.buildId !== target.actual.buildId || actual.releaseId !== target.actual.releaseId) throw Error('目标版本的历史记录与当前运行版本不符');
    }
    await writeJson(requestFile(id),{...req,head:scope.head,version:scope.version,target:manifest.target,evidence:manifest.evidence,
      risk:manifest.risk,reviewTaskId:manifest.reviewTaskId,recheckedAt:new Date().toISOString(),previousVersion:req.version});
    return {state:'registered',taskId:id,version:scope.version};
  });
}
export async function releaseCommand(args) {
  const [action,id,filename] = args;
  if(action === 'scope') return workspace();
  if(action === 'recheck') return recheck(id,await readJson(filename));
  if(action === 'request') return submit(id,await readJson(filename));
  if(action === 'status') return {requests:await entries('origins'),jobs:await entries('jobs')};
  throw Error('使用 scope | request <本任务编号> <整包核对文件> | status');
}
if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ready = async () => {
    if (process.argv[2] !== 'request') return;
    if (process.platform !== 'darwin') throw Error('自动发布协调当前仅支持 macOS 受控服务');
    const { createMacWatchdog } = await import('./negus-watchdog-macos.mjs');
    const monitor = await createMacWatchdog().status();
    if (!monitor.loaded || !monitor.installed) throw Error('维护 watchdog 未加载，未登记发布申请');
    const cfg = await config(), probe = await http(cfg,'/api/maintenance',{key:await maintenanceKey()});
    if (probe.status !== 200 || !probe.body?.releaseCoordination || probe.body.root !== root || probe.body.pid !== cfg.state?.pid) throw Error('当前运行服务未接入发布结果回传，未登记申请');
  };
  ready().then(()=>releaseCommand(process.argv.slice(2))).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1;});
}
