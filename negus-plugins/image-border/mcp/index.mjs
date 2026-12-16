import { z } from 'zod';

export default function registerTools({ register, id, deps, workError }) {
  const description = '给现有图片加白边，用网页同款裁剪、旋转和细节参数在本机确定性处理。preview 默认 JPEG 82，成品默认 JPEG 100，可选 PNG。';
  register('image_border', description + ' 在原对话可使用消息里对应的附件编号，成品自动显示。', {
    file:id,size:z.enum(['default','original','preview']).optional(),optimize:z.boolean().optional(),
    high:z.int().min(0).max(100).optional(),midHigh:z.int().min(0).max(100).optional(),
    format:z.enum(['jpeg','png']).optional(),quality:z.int().min(60).max(100).optional(),
  },async(a,p,_,ctx)=>{
    const {borderOutput}=await import('../backend/index.mjs');
    const chat = ctx.pluginActor && deps.chatPluginAttachments;
    const input = chat ? await chat.readAttachment(a.file, ctx.pluginActor)
      : { name: deps.locate(p, a.file).entry.name, bytes: await deps.readFile(p, a.file) };
    let output;
    try { output = await borderOutput(input.bytes, a, input.name); }
    catch (error) { if (error.imageBorderError) throw workError(error.message); throw error; }
    const { bytes, name, mimeType, ...dimensions } = output;
    await ctx.checkIdentity();
    if (chat) chat.checkAttachment(a.file, ctx.pluginActor);
    return {...await (chat || deps).saveFile(p,bytes,name,mimeType),...dimensions};
  },false,true,{nativeAttachment:true});
}
