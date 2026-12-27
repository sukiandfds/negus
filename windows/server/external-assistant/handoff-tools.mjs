import { z } from 'zod';

export function registerHandoffTools(register, operations) {
  const define = (name, { description, fields, annotations }, action) => {
    const { requestId, ...argsSchema } = fields;
    register(name, description, argsSchema, (args, _, __, ctx) =>
      operations.handoff({ action, ...args }, ctx), true, !annotations?.readOnlyHint, { ownReceipt: true, requestId, skipDirectory: true });
  };
  define('delegate_task', {
    description: '授权后委派在册员工，仅提到同事名字不派工。群内征求意见、验收或等结果继续处理时保留 notifySource=true（默认），仅纯告知且无需后续处理可设 false。',
    fields: ({ project: z.string().trim().min(1).max(240).optional(), requestId: z.string().min(1), agentId: z.string().min(1), title: z.string().min(1), instructions: z.string().min(1), notifySource: z.boolean().optional(),
      modelProviderId: z.string().min(1).optional(), model: z.string().min(1).optional(), reasoningEffort: z.string().min(1).optional() }),
  }, 'delegate');
  define('create_background_task', {
    description: '独立后台执行。要求沿用当前对话模型和强度时传 inheritModel=true。外部 HTTP 无来源对话时请指定 model 和 modelProviderId。要求等结果时传 waitForResult=true，短任务直接返回结果，超时自动回传。实选见 startup。',
    fields: ({ project: z.string().trim().min(1).max(240).optional(), requestId: z.string().min(1), title: z.string().min(1), instructions: z.string().min(1),
      inheritModel: z.boolean().optional(), waitForResult: z.boolean().optional(),
      modelProviderId: z.string().min(1).optional(), model: z.string().min(1).optional(), reasoningEffort: z.string().min(1).optional() }),
  }, 'background');
  define('followup_background_task', {
    description: '按任务编号追加要求，可指定其他员工、对话或群中的任务。沿用原 taskId、线程和供应商。同一次调用重试须使用相同 requestId。未确认发送时只核对，不重复发送。',
    fields: ({ taskId: z.string().min(1), requestId: z.string().min(1), instructions: z.string().min(1) }),
  }, 'followup');
  define('publish_group_notice', {
    description: '在负责人的同一条群状态中立即发布重要风险、需要用户决定的具体问题或无法继续的阻塞。用一两句说清影响和需要用户做什么。普通排查和进度留在任务详情。',
    fields: ({ sourceTask: z.string().trim().min(1).optional(), requestId: z.string().trim().min(1).max(80),
      kind: z.enum(['risk', 'decision', 'blocker']), text: z.string().trim().min(1).max(240) }),
  }, 'groupNotice');
  define('list_tasks', {
    description: '只读来源派工，taskIds跨员工批查；本机无来源按project或taskIds。state/result/error报执行；按delivery.target核对送达目标，project仅项目事件，conversation按threadId核对原对话，不查来源消息；有url原样用，不重建。所问字段已返回即答，不查详情。delegatesOnly=true仅列可委派员工编号、姓名、职责。',
    fields: { project: z.string().trim().min(1).max(240).optional(), taskIds: z.array(z.string().trim().min(1).max(240)).min(1).max(100).optional(), delegatesOnly: z.boolean().optional() }, annotations: { readOnlyHint: true },
  }, 'list');
}
