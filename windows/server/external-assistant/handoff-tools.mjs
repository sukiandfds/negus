import { z } from 'zod';
import { denied } from './access.mjs';

export function registerHandoffTools(register, operations) {
  const call = (action, args) => operations.handoff({ action, ...args });
  const define = (name, { description, fields, annotations }, run) => {
    const allowed = () => operations?.allowsHandoff?.(name);
    const { requestId, ...argsSchema } = fields;
    register(name, description, argsSchema, async (args, _, __, ctx) => {
      if (!allowed()) {
        if (name === 'list_tasks')
          throw Object.assign(Error('list_tasks 只查询当前来源对话的派工；请用 task_list 加项目编号查项目任务。'), { statusCode: 400, publicWorkError: true });
        throw denied();
      }
      return run(args);
    }, true, !annotations?.readOnlyHint, { ownReceipt: true, requestId, skipDirectory: true });
  };
  define('delegate_task', {
    description: '将用户已授权的工作异步交给现有员工。工具会短暂等待真实启动事件并返回 startup；只有 startup.confirmed=true 才能告诉用户任务已开始。false 时按 startup.state 和 startup.error 报告任务已创建但未启动、启动失败或仍在等待。群内请求意见、验收或等待结果继续处理时保持 notifySource 为 true（默认），纯告知且无需后续处理时可设为 false。重试同一次交接必须沿用 requestId；新的工作使用新的 requestId。普通提到同事名字不会派发任务。',
    fields: ({ requestId: z.string().min(1), agentId: z.string().min(1), title: z.string().min(1), instructions: z.string().min(1), notifySource: z.boolean().optional(),
      modelProviderId: z.string().min(1).optional(), model: z.string().min(1).optional(), reasoningEffort: z.string().min(1).optional() }),
  }, args => call('delegate', args));
  define('create_background_task', {
    description: '将用户已授权的执行工作放到独立后台对话。派工时读取 Negus 的 runtime/model-routing.json：先尝试目标模型在首选渠道，再尝试同一模型的其他渠道，随后按配置顺序尝试其他模型；实际渠道和模型写入任务记录。只指定模型时按此配置匹配；model 也可填配置名称以使用该配置默认模型。仅用户明确指定配置时传 modelProviderId，勿自行填 current。工具会短暂等待真实启动事件并返回 startup；只有 startup.confirmed=true 才能告诉用户任务已开始，false 时报告真实状态和错误。普通对话派工后，由后台在五分钟内核对状态。阶段结果会立即回传并顺延五分钟；终态取消后续核对。结果会自动回到本对话；重试沿用 requestId。',
    fields: ({ requestId: z.string().min(1), title: z.string().min(1), instructions: z.string().min(1),
      modelProviderId: z.string().min(1).optional(), model: z.string().min(1).optional(), reasoningEffort: z.string().min(1).optional() }),
  }, args => call('background', args));
  define('followup_background_task', {
    description: '按任务编号追加要求，可指定其他员工、对话或群中的任务。沿用原 taskId、线程和供应商。同一次调用重试须使用相同 requestId。未确认发送时只核对，不重复发送。',
    fields: ({ taskId: z.string().min(1), requestId: z.string().min(1), instructions: z.string().min(1) }),
  }, args => call('followup', args));
  define('publish_group_notice', {
    description: '在负责人的同一条群状态中立即发布重要风险、需要用户决定的具体问题或无法继续的阻塞。用一两句说清影响和需要用户做什么。普通排查和进度留在任务详情。',
    fields: ({ requestId: z.string().trim().min(1).max(80),
      kind: z.enum(['risk', 'decision', 'blocker']), text: z.string().trim().min(1).max(240) }),
  }, args => call('groupNotice', args));
  define('list_tasks', {
    description: '来源对话可按编号跨员工查任务进度，直接传 taskIds（原编号数组），一次读取 tasks 的 state、result、error 和原任务 url。无来源对话的本机 MCP 可传 project 按项目查询，或传 taskIds 按编号查询。delivery 单列回传状态。仅查可委派的在册员工时传 delegatesOnly: true，只返回 delegates（编号、姓名、职责）。项目任务也可从 task_list 查看。',
    fields: { project: z.string().trim().min(1).max(240).optional(), taskIds: z.array(z.string().trim().min(1).max(240)).min(1).max(100).optional(), delegatesOnly: z.boolean().optional() }, annotations: { readOnlyHint: true },
  }, args => call('list', args));
}
