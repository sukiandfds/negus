import { maxFiles, maxUploadBytes } from '../media/attachment-limits.mjs';
import { selectDraftAttachments, selectDraftImage } from '../media/draft-attachments.mjs';
import { presentConversationMessage } from '../media/heartbeat-text.mjs';
import { z } from 'zod';
import { denied } from './access.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';

export const attachmentInput = z.strictObject({
  name:z.string().min(1).max(120).regex(/^[^/\\\x00-\x1f]+$/u),
  mimeType:z.string().max(120).regex(/^[\w.+-]+\/[\w.+-]+$/u),
  base64:z.string().min(4).max(Math.ceil(maxUploadBytes / 3) * 4),
});
export const textInput = z.strictObject({
  name:attachmentInput.shape.name,
  mimeType:z.string().max(120).regex(/^text\/[\w.+-]+(?:;\s*charset=utf-8)?$/i),
  text:z.string().min(1).max(maxUploadBytes),
});
function projectUpload(bytes, name, mimeType, media, protectedValues) {
  if (protectedValues.some(s=>bytes.includes(Buffer.from(s)))) throw denied();
  const sha256=createHash('sha256').update(bytes).digest('hex');
  return { name,mimeType,sha256,size:bytes.length,upload:signal=>media.upload([bytes],{name,mimeType,digest:sha256,signal}) };
}

export function prepareUpload({name,mimeType,base64,text},media,protectedValues,workError) {
  const bytes = text === undefined ? Buffer.from(base64,'base64') : Buffer.from(text);
  if (bytes.length > maxUploadBytes) throw workError('原文件最大 20 MiB');
  if (!bytes.length || (base64 !== undefined && bytes.toString('base64')!==base64))
    throw workError('附件须为标准 base64，原文件最大 20 MiB');
  return projectUpload(bytes,name,mimeType,media,protectedValues);
}

export async function readLinkedFileChunk(file, root, {offset,size}, protectedValues, workError) {
  const relative = path.relative(await fs.realpath(root),file);
  if (!relative || relative === '..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative)) throw denied();
  const handle = await fs.open(file,constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const stat = await handle.stat({ bigint: true });
    const length = Number(stat.size);
    if (!stat.isFile() || length > maxUploadBytes) throw workError('文件超过 20 MiB 或已失效');
    const content = await readVerifiedBytes(handle, stat, protectedValues, { offset, size }, { workError });
    return {name:path.basename(file),encoding:'base64',content:content.toString('base64'),size:length,
      next:offset+content.length<length?offset+content.length:null};
  } finally { await handle.close(); }
}

// Each MCP request has a new server. Reuse only validation stamps, never file contents.
const verifiedFiles = new Set();
async function readProjectBytes(entry, version, protectedValues, range) {
  const handle = await fs.open(entry.path, 'r');
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || Number(stat.size) !== version.size) throw denied();
    return await readVerifiedBytes(handle, stat, protectedValues, range, { version });
  } finally { await handle.close(); }
}

async function readVerifiedBytes(handle, stat, protectedValues, range, { version, workError }) {
  const scope = createHash('sha256').update(JSON.stringify(protectedValues)).digest('hex');
  const key = [version?.sha256 || 'link', stat.dev, stat.ino, stat.size, stat.ctimeNs, stat.mtimeNs, scope].join(':');
  let bytes;
  if (!range) {
    bytes = await handle.readFile();
  } else {
    const buffer = Buffer.alloc(range.size);
    const { bytesRead } = await handle.read(buffer, 0, range.size, range.offset);
    bytes = buffer.subarray(0, bytesRead);
  }
  if (!verifiedFiles.has(key)) {
    const hash = version && createHash('sha256');
    const patterns = protectedValues.map(value => Buffer.from(value));
    const overlap = Math.max(0, ...patterns.map(value => value.length - 1));
    let tail = Buffer.alloc(0);
    const chunks = range ? handle.createReadStream({ start: 0, autoClose: false }) : [bytes];
    for await (const part of chunks) {
      hash?.update(part);
      const window = tail.length ? Buffer.concat([tail, part]) : part;
      if (patterns.some(value => window.includes(value))) throw denied();
      if (overlap) tail = window.subarray(-overlap);
    }
    if (hash && hash.digest('hex') !== version.sha256) throw denied();
  }
  const after = await handle.stat({ bigint: true });
  if (after.ctimeNs !== stat.ctimeNs || after.mtimeNs !== stat.mtimeNs || after.size !== stat.size) {
    throw workError ? workError('文件已更改，请重新打开') : denied();
  }
  verifiedFiles.delete(key);
  verifiedFiles.add(key);
  if (verifiedFiles.size > 64) verifiedFiles.delete(verifiedFiles.values().next().value);
  return bytes;
}

export function fileAccess(deps, records, protectedValues=[]) {
  const {media, museMessages} = deps;
  const storeUpload = async (p,upload,signal) => {
    signal?.throwIfAborted();
    const entry=await upload.upload(signal);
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
    if (version.size > 32 * 1024 * 1024) throw denied();
    return readProjectBytes(entry, version, protectedValues);
  };
  return {storeUpload,saveFile,readFile,locate};
}

export function registerFileTools({ deps, register, id, media, protectedValues, workError }) {
  register('attachment_draft_edit','移除调用方草稿中的单件或撤掉未提交的草稿；保留已上传文件编号。进行中的上传由发起传输的客户端取消。',{
    files:z.array(id).max(maxFiles),remove:id.optional(),discard:z.boolean().optional(),
  },(a,p)=>{
    if (a.discard && a.remove) throw workError('请选择移除单件或撤掉整份草稿');
    const items = [...new Set(a.files)].map(id=>({id,...deps.locate(p,id)}));
    if (a.remove && !items.some(item=>item.id===a.remove)) throw workError('请指定草稿中已有的附件');
    const {attachments} = selectDraftAttachments(a.discard ? [] : items,{remove:a.remove});
    return {files:attachments.map(item=>item.id)};
  });
  register('file_upload','上传不超过 20 MiB 的项目文件；图片可提交预览版本或随本次上传选择原件',{
    attachment:z.union([attachmentInput,textInput]),includeOriginal:z.boolean().optional(),original:attachmentInput.optional(),
  },async (a,p,_,ctx)=>{
    if (a.includeOriginal && (!a.original?.mimeType.startsWith('image/') || !a.attachment.mimeType.startsWith('image/')))
      throw workError('附带原图时请提供本次选择的原始图片；已上传的附件按原编号复用');
    const file=selectDraftImage(a.original,a.attachment,a.includeOriginal);
    const upload=prepareUpload(file,media,protectedValues,workError);
    return deps.storeUpload(p,upload,ctx.signal);
  },false,true);
  register('file_read','按 file 分段读取。对话生图、白边成品省略 project，项目文件传 project。核对图片可只读前 32 字节。',{
    encoding:z.enum(['base64','utf8']).default('base64'),
    file:id,offset:z.number().int().nonnegative().default(0),size:z.number().int().min(1).max(65536).default(32768)},async(a,p,_,ctx)=>{
    function chunk(bytes,mime,size) {
      const encoding=a.encoding;
      let content;
      if (encoding==='utf8') {
        try {
          const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
          content=decoder.decode(bytes,{stream:a.offset+bytes.length<size});
        } catch {
          throw workError('请从 UTF-8 字符边界读取文本，二进制文件用 base64');
        }
        if (!content && bytes.length) throw workError('请至少读取 4 字节以容纳完整字符');
      } else content=bytes.toString('base64');
      const end=a.offset+(encoding==='utf8' ? Buffer.byteLength(content) : bytes.length);
      return {content,encoding,mime,size,next:end<size?end:null};
    }
    if (ctx.outputKey && !p) {
      const chat = deps.chatPluginAttachments;
      const { bytes } = await chat.readAttachment(ctx.outputKey, ctx.credentialId);
      const { mimeType } = chat.checkAttachment(ctx.outputKey,ctx.credentialId);
      return chunk(bytes.subarray(a.offset,a.offset+a.size),mimeType,bytes.length);
    }
    if (!p) throw workError('请传项目文件所属的 project，或本次对话生图、白边回执的 file');
    const {entry,version}=deps.locate(p,a.file);
    const bytes = await readProjectBytes(entry, version, protectedValues, a);
    return chunk(bytes, entry.mimeType, version.size);
  },false,false,{nativeAttachment:true});
}

export function messageFiles(row) {
  // Never resolve an arbitrary media id copied into Markdown by a sender.
  const files = new Map();
  const add = file => { if (file?.id && !files.has(file.id)) files.set(file.id,file); };
  for (const file of row.attachments || []) add(file);
  for (const block of row.blocks || []) {
    add(block.file);
    for (const file of block.inlineFiles || []) {
      if (file.url && block.text?.includes(file.url)) add(file);
    }
  }
  return files;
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
    const byId = messageFiles(row);
    const file = a.file ? byId.get(a.file) : [...byId.values()][a.index];
    if (!file) throw workError('当前消息没有该附件，请按 message_get 返回的附件编号或顺序选择');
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
    return deps.saveFile(p,output.bytes,output.name,output.mimeType);
  },false,true);
}
