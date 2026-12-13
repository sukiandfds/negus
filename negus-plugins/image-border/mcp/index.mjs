import { z } from 'zod';

export default function registerTools({ register, id, deps, workError, chat = false }) {
  const description = '给现有图片加白边，用网页同款裁剪、旋转和细节参数在本机确定性处理。preview 默认 JPEG 82，成品默认 JPEG 100，可选 PNG。';
  register('image_border',description + (chat
    ? ' 从消息的「Negus 本机插件附件」取对应 file 编号。成功时自动在原对话展示可下载的成品，请勿重复贴图。'
    : ''),{
    file:id,size:z.enum(['default','original','preview']).optional(),optimize:z.boolean().optional(),
    high:z.int().min(0).max(100).optional(),midHigh:z.int().min(0).max(100).optional(),
    format:z.enum(['jpeg','png']).optional(),quality:z.int().min(60).max(100).optional(),
  },async(a,p,_,ctx)=>{
    const {borderOutput}=await import('../backend/index.mjs');
    const input = chat ? await deps.readAttachment(a.file)
      : { name: deps.locate(p, a.file).entry.name, bytes: await deps.readFile(p, a.file) };
    let output;
    try { output = await borderOutput(input.bytes, a, input.name); }
    catch (error) { if (error.imageBorderError) throw workError(error.message); throw error; }
    const { bytes, name, mimeType, ...dimensions } = output;
    await ctx.checkGrant();
    return {...await deps.saveFile(p,bytes,name,mimeType),...dimensions};
  },false,true);
}
