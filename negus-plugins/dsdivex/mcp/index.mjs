import { z } from 'zod';
import { localActor } from '../../../windows/server/external-assistant/access.mjs';

export default function registerTools({ register, workError, deps }) {
  register('dsdivex_browser',
    'DSDiveX 后台网页操作。传公开 HTTPS 网址和文字任务，使用 Negus 已配置的默认模型（可传 model、modelProviderId 指定）在浏览器内点击、输入和滚动，不占用用户桌面，按 visible 核实结果。默认 browserMode=isolated 使用全新独立浏览器，仅限同站公开网页；browserMode=dedicated 连接本机已登录的专用 Chrome（默认 CDP http://127.0.0.1:9222），只允许 bilibili.com、douyin.com、xiaohongshu.com，在一个临时标签页内操作后关闭；modelProxy 可指定模型 API 代理地址。禁止传入账号凭据。',
    { url: z.string().url().max(2048), goal: z.string().trim().min(1).max(1200),
      model: z.string().trim().min(1).max(200).optional(),
      modelProviderId: z.string().trim().min(1).max(200).optional(),
      browserMode: z.enum(['isolated', 'dedicated']).optional(),
      cdpUrl: z.string().url().max(300).optional(),
      modelProxy: z.string().url().max(300).optional() },
    async (args, _, __, ctx) => {
      if (!ctx.nativeTools && ctx.actor !== localActor) throw workError('仅限本机或 Negus 会话');
      const { backgroundBrowser } = await import('../backend/index.mjs');
      const result = await backgroundBrowser(args, ctx, deps);
      return { ...result, isError: !result.completed };
    }, true, true, { skipDirectory: true, ownReceipt: true, requestRequired: false });
}
