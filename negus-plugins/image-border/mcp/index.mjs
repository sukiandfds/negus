import { z } from 'zod';

export default function registerTools({ register, id, deps, workError }) {
  const description = '给现有图片加白边，用网页同款裁剪、旋转和细节参数在本机确定性处理。preview 默认 JPEG 82，成品默认 JPEG 100，可选 PNG。';
  register('image_border', description + ' 对话生图或附件直接传 file，省略 project。项目文件传 project 和 file。请勿传路径。', {
    file:id,size:z.enum(['default','original','preview']).optional(),optimize:z.boolean().optional(),
    high:z.int().min(0).max(100).optional(),midHigh:z.int().min(0).max(100).optional(),
    format:z.enum(['jpeg','png']).optional(),quality:z.int().min(60).max(100).optional(),
  },async(a,p,_,ctx)=>{
    const {borderOutput}=await import('../backend/index.mjs');
    const chat = (ctx.outputKey || ctx.pluginActor) && deps.chatPluginAttachments;
    const key = ctx.outputKey || a.file;
    const actor = ctx.outputKey ? ctx.credentialId : ctx.pluginActor;
    const input = chat ? await chat.readAttachment(key, actor)
      : { name: deps.locate(p, a.file).entry.name, bytes: await deps.readFile(p, a.file) };
    let output;
    try { output = await borderOutput(input.bytes, a, input.name); }
    catch (error) { if (error.imageBorderError) throw workError(error.message); throw error; }
    const { bytes, name, mimeType, ...dimensions } = output;
    await ctx.checkIdentity();
    if (chat) chat.checkAttachment(key, actor);
    const saved = await (p ? deps : chat).saveFile(p,bytes,name,mimeType);
    if (!p) chat.grantOutput({ id:saved.file }, ctx.credentialId);
    return {...saved,...dimensions};
  },false,true,{nativeAttachment:true});
}
