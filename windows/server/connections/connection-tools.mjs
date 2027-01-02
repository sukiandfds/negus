import { z } from 'zod';
import { fromJsonSchema } from '@modelcontextprotocol/client';
import { denied } from '../external-assistant/access.mjs';
import { requestSecret } from './secret-requests.mjs';

export function registerConnectionTools(register, connection, openSecret = requestSecret) {
  const options = { skipDirectory: true, ownReceipt: true, requestRequired: false };
  const native = (name, description, fields, op, write = false) =>
    register(name, description, fields, async (args, _, __, ctx) => {
      if (!ctx.nativeTools) {
        const message = name === 'cloudflare_call'
          ? '读取资源请用 cfg_connection:cloud_resource_list；变更云资源请由本人确认。'
          : '请从有指定对话的 Negus 会话请求私密输入。';
        throw Object.assign(Error(message), { statusCode: 400, publicWorkError: true });
      }
      return op(args, ctx);
    }, true, write, options);
  const read = (name,description,run) => register(name,description,{},run,true,false,{skipDirectory:true});
  read('cloudflare_status', '查看实例共享 Cloudflare 账号状态。', () => connection.status());
  read('cloudflare_discover', '读取已连接的 Cloudflare 工具及输入格式。', async () => {
    const status = await connection.status();
    if (!status.connected) return {connected:false,tools:[],toolCount:0,nextStep:'请在设置中连接 Cloudflare 账号'};
    const {tools} = await connection.tools();
    return {connected:true,tools,toolCount:tools.length};
  });
  native('cloudflare_call', '调用已经发现的 Cloudflare 工具；写操作按用户明确要求执行。', {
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
  native('request_secret_input', '/skill secret-input：在当前对话打开私密凭据输入框。描述凭据用途、获取位置和格式，不填真实值。用户保存后写入主机钥匙串；发起请求不等于已保存。', {
    thread: z.string().regex(/^[\w-]{1,128}$/u),
    kind: z.enum(['google', 'resend']),
    label: z.string().trim().min(1).max(80),
    instruction: z.string().trim().min(1).max(500),
  }, ({ thread, kind, label, instruction }, ctx) => {
    if (!ctx.threadIds.includes(thread)) throw denied();
    return openSecret(thread, kind, label, instruction);
  }, true);
}
