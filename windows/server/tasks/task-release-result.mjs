import path from 'node:path';
import { readJson } from '../../../scripts/negus-service-common.mjs';
const terminal = new Set(['verified','failed','rolled-back','rollback-failed']);
export async function releaseResult(id, base) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/u.test(id)) throw Error("无效任务编号");
  const req = await readJson(path.join(base,'origins',id+'.json'));
  if(!req) return null;
  if (!/^[a-f0-9]{64}$/u.test(req.version)) throw Error("申请版本格式错误");
  const job = await readJson(path.join(base,'jobs',req.version+'.json'));
  if(!job || !terminal.has(job.phase)) return {pending:true};
  return {text:`发布作业 ${job.id}：${job.phase}；${job.reason || job.outcome || ''}；实际运行版本：${job.actual?.buildId || '未读取'}${job.actual?.releaseId ? ' / '+job.actual.releaseId : ''}`};
}
