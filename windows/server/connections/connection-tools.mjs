import { z } from 'zod';
import { fromJsonSchema } from '@modelcontextprotocol/client';
import { denied } from '../external-assistant/access.mjs';
import { requestSecret } from './secret-requests.mjs';

export function registerConnectionTools(register, connection, openSecret = requestSecret) {
  const options = { ownReceipt: true, requestRequired: false };
  const native = (name, description, fields, op, write = false) =>
    register(name, description, fields, async (args, _, __, ctx) => {
      if (!ctx.nativeTools) {
        const message = name === 'cloudflare_status' || name === 'cloudflare_discover'
          ? '此操作需要 Negus 会话运行身份。外部助手可用 connection_status 加个人主项目编号查看共享账号状态。'
          : '此操作仅限 Negus 会话运行身份。';
        throw Object.assign(Error(message), { statusCode: 400, publicWorkError: true });
      }
      await ctx.checkGrant();
      return op(args, ctx);
    }, true, write, options);
  native('cloudflare_status', '用 Negus 会话运行身份查看共享 Cloudflare 账号状态。外部助手使用 connection_status。', {}, () => connection.status());
  native('cloudflare_discover', '用 Negus 会话运行身份列出官方 Cloudflare 工具及输入格式。', {}, () => connection.tools());
  native('cloudflare_call', '调用已经发现的 Cloudflare 工具；写操作须经用户明确授权。', {
    name: z.string().max(100), arguments: z.record(z.string(), z.unknown()),
  }, async params => {
    const { tools } = await connection.tools();
    const tool = tools.find(item => item.name === params.name);
    if (!tool) throw Object.assign(Error('请先查询 Cloudflare 工具列表并选择返回的工具。'), { publicWorkError: true });
    if ((await fromJsonSchema(tool.inputSchema)['~standard'].validate(params.arguments)).issues)
      throw Object.assign(Error('工具参数与列表中的输入格式不匹配。'), { publicWorkError: true });
    const response = await connection.call(params);
    if (response.isError) throw Object.assign(Error('Cloudflare 工具执行失败，请核对工具名称、参数及账号权限。'), { publicWorkError: true });
    return { result: response.structuredContent ?? response.content };
  }, true);
  native('request_secret_input', '在当前 Negus 对话打开私密凭据输入框，请只描述所需凭据。', {
    thread: z.string().regex(/^[\w-]{1,128}$/u),
    kind: z.enum(['google', 'resend']),
    label: z.string().trim().min(1).max(80),
    instruction: z.string().trim().min(1).max(500),
  }, ({ thread, kind, label, instruction }, ctx) => {
    if (!ctx.threadIds.includes(thread)) throw denied();
    return openSecret(thread, kind, label, instruction);
  }, true);
}
