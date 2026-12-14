import { z } from 'zod';
import { ongoingCreate, ongoingControl } from './ongoing.mjs';
import { denied } from '../external-assistant/access.mjs';
import { checkDispatchSource } from '../tasks/assistant-work.mjs';

export function registerDotTools({ deps, register, id }) {
  register('dot_briefing', '读取 Dot 简报和重点关注更新；可按已授权项目筛选。', {
    project: id.optional(), updatesOnly: z.boolean().optional(),
  }, (args, project, projects) => {
    if (args.project && !project) throw denied();
    return deps.dot.briefing({ projects }, args);
  }, true);
  register('dot_follow', '关注或取消关注任务，或用简报中的 revision 标记当前更新已阅。与网页共用关注状态。', {
    item: id, action: z.enum(['follow', 'unfollow', 'read']), revision: z.string().optional(),
  }, (args, project, projects, ctx) =>
    deps.dot.follow({ projects }, args, ctx.actor, project.projectId, ctx.checkGrant), false, true,
  { broadcast: false });

  if (!deps.ongoingDot) return;
  const ongoing = deps.ongoingDot;
  register('dot_ongoing_list', '查看持续事项、已核对的成果、依据、原会话和下次检查时间。无项目参数时列出所有获准项目。', {
    project: id.optional(), item: id.optional(),
  }, (args, _, projects) => ongoing.list({ projects }, args), true);
  function actor(ctx) {
    if (!ctx.nativeTools) return { kind: 'assistant', actor: ctx.actor, credentialId: ctx.credentialId, callId: ctx.callId };
    if (!ctx.dotOrigin || !ctx.threadIds.includes(ctx.dotOrigin)) throw denied();
    const status = deps.execution.getStatus(ctx.dotOrigin);
    if (!status.active || !status.turnId) throw denied();
    return { kind: 'runtime', actor: ctx.actor, agentId: ctx.dotAgent, origin: ctx.dotOrigin, turnId: status.turnId, callId: ctx.callId };
  }
  const opts = { ownReceipt: true, broadcast: false };
  register('dot_ongoing_create', '用户明确交办持续工作时创建真实事项。默认检查授权项目的任务与成果变化。可安排首次时间和周期，单次请设 watchChanges=false 且不传间隔。files 引用项目附件，documents 提交文本文件，publicRefs 仅填写用户指定的公开 HTTPS 地址。delegation 授权草稿任务，saveArtifact 将核验通过的草稿存为项目成果。原生助理使用当前来源会话，外部助手须提供同项目的 thread。', ongoingCreate,
    (args, _, projects, ctx) => {
      if (args.delegation) checkDispatchSource(ctx);
      return ongoing.create({ projects, checkGrant: ctx.checkGrant }, args, actor(ctx));
    }, false, true, opts);
  register('dot_ongoing_control', '补充指示、暂停、恢复或停止自己发起的持续事项。instruct 需要 note；暂停和停止会中止正在进行的工作。', ongoingControl,
    (args, _, projects, ctx) => ongoing.control({ projects, checkGrant: ctx.checkGrant }, args, actor(ctx)), false, true, opts);
}
