import { maxUploadBytes } from '../media/attachment-limits.mjs';
import { presentConversationMessage } from '../media/heartbeat-text.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';

export const attachmentInput = z.strictObject({
  name:z.string().min(1).max(120).regex(/^[^/\\\x00-\x1f]+$/u),
  mimeType:z.string().max(120).regex(/^[\w.+-]+\/[\w.+-]+$/u),
  base64:z.string().min(4).max(Math.ceil(maxUploadBytes / 3) * 4),
});
function projectUpload(bytes, name, mimeType, media, protectedValues) {
  if (protectedValues.some(s=>bytes.includes(Buffer.from(s)))) throw denied();
  const sha256=createHash('sha256').update(bytes).digest('hex');
  return { name,mimeType,sha256,size:bytes.length,upload:()=>media.upload([bytes],{name,mimeType,digest:sha256}) };
}

export function prepareUpload({name,mimeType,base64},media,protectedValues,workError) {
  const bytes = Buffer.from(base64,'base64');
  if (!bytes.length || bytes.length > maxUploadBytes || bytes.toString('base64')!==base64)
    throw workError('附件须为标准 base64，原文件最大 20 MiB');
  return projectUpload(bytes,name,mimeType,media,protectedValues);
}

export function fileAccess(deps, records, protectedValues=[]) {
  const {media, museMessages} = deps;
  const storeUpload = async (p,upload) => {
    const entry=await upload.upload();
    museMessages.saveUpload(p.projectId,entry.id,upload.sha256,upload.size);
    return {file:entry.id,name:entry.name,size:upload.size,mimeType:entry.mimeType};
  };
  const saveFile = (p,bytes,name,mimeType) => storeUpload(p,projectUpload(bytes,name,mimeType,media,protectedValues));
  const locate = (p,id) => {
    const version=museMessages.submittedFile(p.projectId,id)
      || records(p).flatMap(r=>r.versions).find(v=>v.sourceMediaId===id);
    if (!version?.sha256) throw denied();
    const entry=media.resolveMany([id])[0];
    if (!entry) throw denied();
    return {entry,version};
  };
  const readFile = async (p,id) => {
    const {entry,version}=locate(p,id);
    if (version.size > 32*1024*1024) throw denied();
    const bytes=await fs.readFile(entry.path);
    if (createHash('sha256').update(bytes).digest('hex')!==version.sha256) throw denied();
    if (protectedValues.some(s=>bytes.includes(Buffer.from(s)))) throw denied();
    return bytes;
  };
  return {storeUpload,saveFile,readFile,locate};
}

export function registerFileTools({ deps, register, id, media, protectedValues, workError }) {
  register('file_upload','上传不超过 20 MiB 的项目文件',{attachment:attachmentInput},async (a,p)=>{
    const upload=prepareUpload(a.attachment,media,protectedValues,workError);
    return deps.storeUpload(p,upload);
  },false,true);
  register('file_read','分段读取本项目成果版本或 message_submit 回执中的 file',{file:id,offset:z.number().int().nonnegative().default(0),size:z.number().int().min(1).max(65536).default(32768)},async(a,p)=>{
    const {entry,version}=deps.locate(p,a.file);
    const handle=await fs.open(entry.path,'r');
    try{const stat=await handle.stat();
      if(!stat.isFile()||stat.size!==version.size)throw denied();
      const buf=Buffer.alloc(a.size);const {bytesRead}=await handle.read(buf,0,a.size,a.offset);
      const hash=createHash('sha256');
      const patterns=protectedValues.map(x=>Buffer.from(x));
      const overlap=Math.max(0,...patterns.map(x=>x.length-1));let tail=Buffer.alloc(0);
      for await(const chunk of handle.createReadStream({start:0,autoClose:false})){
        hash.update(chunk);const window=Buffer.concat([tail,chunk]);if(patterns.some(x=>window.includes(x)))throw denied();
        tail=overlap?window.subarray(-overlap):Buffer.alloc(0);
      }
      if(hash.digest('hex')!==version.sha256 || (await handle.stat()).ctimeMs!==stat.ctimeMs)throw denied();
      return {content:buf.subarray(0,bytesRead).toString('base64'),encoding:'base64',mime:entry.mimeType,size:stat.size,next:a.offset+bytesRead<stat.size?a.offset+bytesRead:null};
    }finally{await handle.close();}
  });
}

export function registerMessageExports({deps,register,id,getMessage,workError}) {
  const source = {thread:id.optional(),room:id.optional(),message:id};
  async function message(a,p) {
    if (!!a.room === !!a.thread) throw workError('请选择一个群或对话');
    if (a.room) {
      const room = deps.roomDirectory.get(a.room);
      if (room?.info().projectId !== p.projectId) throw denied();
      const row = room.getMessage(a.message);
      if (!row) throw denied();
      return row;
    }
    return getMessage(p,a);
  }
  register('message_copy','取得单聊或群聊复制按钮对应的文本，保留 Markdown、代码和换行。',source,async(a,p)=>{
    const row = await message(a,p);
    const shown = presentConversationMessage({...row,text:row.text || ''});
    return {text:shown.message.text};
  });
  register('message_file_get','按消息导出图片或附件，默认保存 WebP，original 取原文件，返回 file_read 可读取的编号。',{
    ...source, file:id.optional(), index:z.int().nonnegative().default(0),
    format:z.enum(['webp','original']).optional(),
  },async(a,p,_,ctx)=>{
    const row = await message(a,p);
    const files = [...(row.attachments || []),...(row.blocks || []).map(b=>b.file)].filter(file=>file?.id);
    const byId = new Map(files.map(file=>[file.id,file]));
    const file = a.file ? byId.get(a.file) : [...byId.values()][a.index];
    if (!file) throw denied();
    const [entry] = deps.media.resolveMany([file.id]);
    if (!entry) throw workError('原消息文件已失效');
    const isImage = entry.mimeType.startsWith('image/');
    const save = a.format ? a.format === 'webp' : isImage;
    if (save && !isImage) throw workError('该附件不是图片');
    if (!save && [file.url,entry.url].some(url=>/[?&]webpOnly=1(?:&|$)/u.test(url)))
      throw workError('该图片只附带 WebP，请选择保存图片');
    const stat = await fs.stat(entry.path);
    if (!stat.isFile() || stat.size + ':' + stat.mtimeMs !== entry.signature) throw denied();
    if (!save && stat.size > maxUploadBytes) throw workError('原文件超过 20 MiB 附件上限');
    const output = save ? await deps.media.displayImage(entry) : { ...entry, bytes:await fs.readFile(entry.path) };
    if ((await fs.stat(entry.path)).ctimeMs !== stat.ctimeMs) throw denied();
    await ctx.checkGrant();
    return deps.saveFile(p,output.bytes,output.name,output.mimeType);
  },false,true);
}
