import { z } from 'zod';
import fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { maxUploadBytes } from '../media/attachment-limits.mjs';
import { imageSize } from 'image-size';
import { prepareUpload, textInput } from './file-tools.mjs';
import { denied } from './access.mjs';
import { assistantSource, projectData } from './project-data.mjs';
import { createImageService } from '../image-generation/image-service.mjs';
import { createImageSettingsStore, requireImageConnection } from '../image-generation/image-settings.mjs';
import { imageProviderArgs, imageProviderOptions, imageReferenceIndex } from '../image-generation/image-tool-inputs.mjs';
import { normalizeProviderImageSize } from '../image-generation/image-contract.mjs';

const author = (project, taskId, actor) => {
  const source = assistantSource(project, { actor });
  return { taskId, workProjectId: project.projectId, createdByAgent: source.actor.id, createdByName: source.actor.name };
};
const resource = ({ id, version, sourceMediaId, name, mimeType, size, htmlPreview }) =>
  ({ artifact: id, version, file: sourceMediaId, name, mimeType, size, ...(htmlPreview && { htmlPreview, downloadUrl: "/api/media/" + sourceMediaId + "?download=1" }) });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const escapeText = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

async function reportHtml(deps, p, { brief, sourceRefs }) {
  const sections = [brief];
  for (const file of sourceRefs) {
    const { entry } = deps.locate(p, file);
    if (!entry.mimeType.startsWith('text/')) throw denied();
    const bytes = await deps.readFile(p, file);
    if (bytes.length > 512 * 1024) throw denied();
    sections.push(entry.name + '\n' + bytes.toString('utf8'));
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeText(brief.split('\n')[0].slice(0,80))}</title>
<style>body{max-width:48rem;margin:auto;padding:4%;font:16px/1.7 sans-serif;overflow-wrap:anywhere}
section{white-space:pre-wrap}section+section{border-top:1px solid #ccc;margin-top:2em;padding-top:1em}</style>
</head><body>${sections.map(text => '<section>' + escapeText(text) + '</section>').join('')}</body></html>`;
}

export function registerOutputTools({ deps, register, id, records, media, protectedValues, workError, resolveTask, rooms }) {
  const write = (name, desc, fields, run) => register(name, desc, fields, run, false, true);
  const find = (p, artifact) => {
    const row = records(p).find(a => a.id === artifact);
    if (!row) throw denied();
    return row;
  };
  function outputTask(p, taskId) {
    if (!taskId) throw workError('请指定成果所属的任务编号');
    return resolveTask(p, taskId);
  }
  write('artifact_record', '登记项目文件或为本助手的成果提交新版，可关联本人在本项目群发布的消息。', {
    task: id.optional(), file: id.optional(), attachment: textInput.optional(),
    groupMessageId: id.optional().describe('仅关联本人已发的群消息，普通登记省略'),
    message: id.optional().describe('旧版群消息编号，非成果说明，请改用 groupMessageId'),
    previous: id.optional(), expectedVersion: z.int().positive().optional(),
  }, async (a, p, _, ctx) => {
    if (Boolean(a.file) === Boolean(a.attachment)) throw workError('请选择已有文件编号或直接提交文本附件');
    if (a.groupMessageId && a.message && a.groupMessageId !== a.message)
      throw workError('群消息编号不一致，请只传 groupMessageId。');
    const requestedMessage = a.groupMessageId ?? a.message;
    const previous = a.previous && find(p, a.previous);
    const { roomId, task } = outputTask(p, a.task ?? previous?.taskId ?? ctx.taskId);
    const identity = author(p, task.id, ctx.actor);
    if (previous && (previous.taskId !== task.id || previous.createdByAgent !== identity.createdByAgent
      || (requestedMessage && previous.messageId && previous.messageId !== requestedMessage))) throw denied();
    const messageId = requestedMessage || previous?.messageId;
    let room;
    if (messageId) {
      const invalidMessage = () => workError('群消息关联无效。普通登记省略 groupMessageId 和旧字段 message，不填成果说明；关联时仅传本人在本项目群已发的消息编号。');
      const possible = roomId ? [{ id: roomId }] : rooms(p);
      room = possible.map(r => deps.roomDirectory.require(r.id))
        .find(r => r.getMessage(messageId)?.authorId === identity.createdByAgent);
      if (!room) throw invalidMessage();
    }
    let mediaId = a.file;
    if (a.attachment) {
      const upload = prepareUpload(a.attachment,media,protectedValues,workError);
      mediaId = (await deps.storeUpload(p,upload,ctx.signal)).file;
    } else if (ctx.outputKey) {
      const chat = deps.chatPluginAttachments;
      const { name, bytes } = await chat.readAttachment(ctx.outputKey,ctx.credentialId);
      const { mimeType } = chat.checkAttachment(ctx.outputKey,ctx.credentialId);
      mediaId = (await deps.saveFile(p,bytes,name,mimeType)).file;
    } else await deps.readFile(p, a.file);
    const artifact = await deps.artifacts.publish({ ...identity, room, messageId, mediaId,
      artifactId: a.previous, expectedVersion: a.expectedVersion ?? previous?.currentVersion });
    return { ...resource(artifact), task:task.id, status:artifact.status };
  });
  register('artifact_open', '打开指定成果版本，返回可用 file_read 读取的项目文件编号。', {
    artifact: id, version: z.int().positive().optional(), format: z.enum(['html','pdf','original']).default('original'),
  }, (a, p) => {
    const item = find(p, a.artifact);
    const chosen = item.versions.find(v => v.version === (a.version ?? item.currentVersion));
    if (!chosen) throw denied();
    if (a.format !== 'original' && chosen.mimeType.split(';')[0] !== (a.format === 'pdf' ? 'application/pdf' : 'text/html'))
      throw workError('请选择对应格式的成果编号');
    return { resource: resource({ ...chosen, id: item.id }) };
  });
  write('web_output_create', '将报告正文和可选文本附件排版为网页和 PDF，返回两件成果编号。', {
    task: id.optional(), brief: z.string().trim().min(1).max(160000), sourceRefs: z.array(id).max(4).default([]),
  }, async (a, p, _, ctx) => {
    const { task } = outputTask(p, a.task ?? ctx.taskId);
    const identity = author(p, task.id, ctx.actor);
    const html = await reportHtml(deps, p, a);
    if (Buffer.byteLength(html) > 5 * 1024 * 1024) throw workError('网页超过 5 MiB，请缩短正文或附件');
    const service = deps.webOutputs;
    const job = await service.createJob({ sourceMessageId: ctx.callId, agentId: identity.createdByAgent });
    try {
      await fs.writeFile(job.htmlFile, html, { flag: 'wx', mode: 0o600 });
      const { artifacts, pdfError } = await service.completeJob({ job, ...identity });
      return { task: task.id, outputs: artifacts.map(resource), pdf: pdfError ? 'failed' : 'ready' };
    } finally { service.abandonJob(job.jobId); }
  });

  register('list_image_models', '读取当前可用的图片模型和默认候选，可选查询价格，不生成图片。',
    { pricing: z.boolean().optional() }, async ({ pricing }) => {
      const client = deps.imageCatalog || deps.imageService || createImageService({ store: deps.imageSettings });
      const models = await client.listModels();
      const defaultModel = client.defaultModel ? await client.defaultModel() : models[0] || null;
      return { models, default_model: defaultModel, ...(pricing ? await client.listPrices(models) : {}) };
    });

  const prompt = z.string().trim().min(1).max(24000);
  const resolution = z.enum(['1K','2K','4K']).default('1K');
  const image = { task: id, prompt, size: z.string().trim().min(1).max(24).optional(), resolution, ...imageProviderOptions };
  const request = operation => async (a, p, _, ctx) => {
    resolveTask(p, a.task);
    const { task, inputs = [], files = inputs, options, count = 1 } = a;
    const params = { task, files, count, ...(options || { prompt: a.prompt, size: a.size, resolution: a.resolution, ...imageProviderArgs(a) }) };
    for (const size of [params.size, params.target_size].filter(Boolean)) {
      try { normalizeProviderImageSize(size, params.resolution); }
      catch { throw workError('尺寸请填写宽高比或像素尺寸，如 3:4 或 1024x1024'); }
    }
    if (params.aspect_source_image_index > files.length) throw workError('参考图序号超过本次附图数量');
    if (operation === 'photo_job' && params.outfit_anchor && files.length === 3)
      throw workError('已有服装参考图和第三张项目图片只能选择一种');
    const { target, revision } = await prepareImages(deps, p, operation, params);
    const kind = { image_generate: '生成图片', image_edit: '编辑图片', photo_job: '照片工作台' }[operation];
    const summary = `${kind} · 任务 ${task} · ${operation === 'photo_job' && files.length === 1 ? '发送默认白衣模卡、脸部特写和原片' : `发送 ${files.length} 张原图`}，输出 ${count} 张 ${params.resolution} ${params.ratio || params.size || params.target_size || ''}${params.model ? ' · 模型 ' + params.model : ''} · ${params.prompt.slice(0, 500)}`;
    return deps.requestApproval(p, ctx, { operation, target, revision, summary, params });
  };
  write('image_generate', '申请向图片供应商发送提示词并生成项目成果，须本人批准。',
    { ...image, count: z.int().min(1).max(4).default(1) }, request('image_generate'));
  write('image_edit', '申请以项目图片为素材改图，须本人批准。',
    { ...image, inputs: z.array(id).min(1).max(6), aspect_source_image_index: imageReferenceIndex(6) }, request('image_edit'));
  write('photo_job_create', '申请在 Lynn 仿拍工作台处理人设图、原片及可选已有服装参考图，须本人批准。', {
    task: id, files: z.array(id).min(1).max(3).describe('个人工作台仅传一张原片即使用默认白衣模卡。自选时依次传人设图、原片、可选纯服装图。'),
    options: z.strictObject({
      prompt, ratio: z.enum(['1:1','3:4','4:3','9:16','16:9','2.35:1']), resolution,
      quality: z.enum(['auto','low','medium','high','xhigh','max']).optional(),
      outfit_anchor: z.string().trim().min(1).max(240).optional().describe('已有服装参考图编号，可取自 photo_outfit_list；指定后直接复用来生成成片。'),
      outfit_group: z.string().trim().min(1).max(120).optional().describe('同一项目、同一人物、同一套服装使用相同分组名；组内首次生成无人服装平铺图，后续复用。'),
      outfit_evidence: z.string().trim().min(1).max(2000).optional().describe('说明哪些照片属于同一套服装，记录在任务中供复核。'),
      outfit_prompt: z.string().trim().min(1).max(12000).optional().describe('需要新建服装参考图时使用的补充要求。'),
    }),
  }, request('photo_job'));
  register('photo_job_list','按当前项目列出网页和 MCP 创建的仿拍任务及实际状态',{
    task:id.optional(),offset:z.int().nonnegative().default(0),limit:z.int().min(1).max(30).default(10),
  },async(a,p)=>{
    if (a.task) resolveTask(p,a.task);
    if (!deps.lynnTasks) throw workError('共享仿拍任务服务尚未接入');
    const rows=(await deps.lynnTasks.list({projectId:p.projectId})).filter(job=>!a.task || job.taskId===a.task);
    const jobs=rows.slice(a.offset,a.offset+a.limit).map(job=>({
      job:job.id, task:job.taskId || null, state:job.state, saveState:job.saveState,
      ratio:job.ratio, resolution:job.resolution, model:job.model, quality:job.quality,
      outfit:job.outfit || null, runId:job.finalRunId || null, source:job.source, createdAt:job.createdAt,
    }));
    return {jobs,next:a.offset+a.limit<rows.length?a.offset+a.limit:null};
  });
  register('photo_job_get', '查询本项目仿拍任务，保存完成后返回成片及比例、分辨率、模型、质量。', {
    job: z.uuid(),
  }, async ({ job }, p) => {
    if (!deps.lynnTasks) throw workError('共享仿拍任务服务尚未接入');
    const taskJob = await deps.lynnTasks.get(job);
    if (!taskJob || taskJob.projectId !== p.projectId) throw denied();
    if (taskJob.taskId) resolveTask(p, taskJob.taskId);
    const files = [];
    if (taskJob.state === 'ready' && taskJob.saveState === 'saved' && taskJob.outputId) {
      const bytes = await deps.lynnTasks.readAsset(taskJob.outputId, p.projectId);
      files.push(await saveImage(deps, p, bytes, 'lynn-' + job));
    }
    let outfitFile = null;
    if (taskJob.outfit?.anchorId) {
      try {
        const bytes = await deps.lynnTasks.readAsset(taskJob.outfit.anchorId, p.projectId);
        outfitFile = await saveImage(deps, p, bytes, 'lynn-outfit-' + taskJob.outfit.anchorId.split('.')[0]);
      } catch {}
    }
    return {
      job, state: taskJob.state, saveState: taskJob.saveState, files,
      ratio: taskJob.ratio, resolution: taskJob.resolution, model: taskJob.model, quality: taskJob.quality,
      outfit: taskJob.outfit || null, outfitFile, runId: taskJob.finalRunId || null,
      error: taskJob.errorDetail || null,
    };
  });
  register('photo_outfit_list', '列出当前项目可复用的服装参考图分组、来源和 runId；编号可传给 photo_job_create.outfit_anchor。', {
    offset:z.int().nonnegative().default(0),limit:z.int().min(1).max(30).default(10),
  }, async ({offset,limit},p)=>{
    if (!deps.lynnTasks) throw workError('共享仿拍任务服务尚未接入');
    const rows=await deps.lynnTasks.listOutfits({projectId:p.projectId});
    const page=rows.slice(offset,offset+limit).map(row=>({
      group:row.groupKey, anchor:row.anchorId, job:row.jobId || null, runId:row.runId || null,
      decision:row.decision, source:row.source, evidence:row.evidence, model:row.model || null,
      quality:row.quality || null, references:row.references || [], updatedAt:row.updatedAt,
    }));
    return {outfits:page,next:offset+limit<rows.length?offset+limit:null};
  });
}

const formats = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
function imageType(bytes) {
  const { type } = imageSize(bytes);
  if (!Object.hasOwn(formats, type)) throw denied();
  return type;
}
function saveImage(deps, p, bytes, stem) {
  const type = imageType(bytes);
  return deps.saveFile(p, bytes, stem + '.' + type, formats[type]);
}

export async function prepareImages(deps, p, operation, params) {
  const settings = deps.imageService
    ? (await deps.imageService.snapshot()).settings
    : await (deps.imageSettings || createImageSettingsStore()).read();
  const entry = settings.configurations.find(v => v.id === settings.defaultId);
  if (!entry) throw Object.assign(Error('请先选择默认图片供应商'), { publicWorkError: true });
  const { baseUrl } = requireImageConnection(entry);
  const inputs = [];
  if (operation === 'photo_job' && params.files.length === 1) {
    if (!deps.lynnTasks?.defaultPersona) throw workError('当前工作台需要提供人设图');
    const bytes = await deps.lynnTasks.defaultPersona(p.projectId);
    inputs.push({ bytes, type: imageType(bytes), hash: digest(bytes) });
  }
  for (const id of params.files) {
    const bytes = await deps.readFile(p, id);
    if (bytes.length > maxUploadBytes) throw denied();
    inputs.push({ bytes, type: imageType(bytes), hash: digest(bytes) });
  }
  let outfitHash = "";
  if (operation === 'photo_job' && params.outfit_anchor) {
    if (!deps.lynnTasks) throw workError('共享仿拍任务服务尚未接入');
    const bytes = await deps.lynnTasks.readAsset(params.outfit_anchor, p.projectId);
    outfitHash = digest(bytes);
  }
  const target = new URL(baseUrl).origin;
  const revision = digest(JSON.stringify([p.projectId, operation, params, inputs.map(i => i.hash),
    outfitHash, settings.revision, entry.id, baseUrl, entry.model, entry.quality || "", process.env.NEGUS_IMAGE_PROVIDER_MODE]));
  return { inputs, settings, revision, target, outfitHash };
}

export async function executeOutput(deps, { projectId, actor, params, operation, revision, target, callId }) {
  const p = (await deps.directory.list()).projects.find(v => v.projectId === projectId);
  if (!p || !['image_generate','image_edit','photo_job'].includes(operation)) throw denied();
  projectData(deps).resolveTask(p, params.task);
  const prepared = await prepareImages(deps, p, operation, params);
  if (prepared.revision !== revision || prepared.target !== target) throw denied();
  const { inputs, settings } = prepared;
  const { prompt, task, resolution, ratio, count, size, quality } = params;
  if (operation === 'photo_job') {
    if (!deps.lynnTasks) throw workError('共享仿拍任务服务尚未接入');
    const uploads = [];
    for (const input of inputs) {
      uploads.push(await deps.lynnTasks.upload(input.bytes, { projectId, source: 'photo_job', kind: 'upload' }));
    }
    if (params.outfit_anchor && uploads[2]) throw workError('已有服装参考图和第三张项目图片只能选择一种');
    const accepted = await deps.lynnTasks.create({
      id: randomUUID(),
      persona: uploads[0].id,
      reference: uploads[1].id,
      outfit_anchor: params.outfit_anchor || uploads[2]?.id || '',
      outfit_group: params.outfit_group || '',
      outfit_evidence: params.outfit_evidence || '',
      outfit_prompt: params.outfit_prompt || '',
      prompt, ratio, resolution, quality,
    }, { projectId, actor, taskId: task, approvalId: callId || '', source: 'photo_job', settings });
    return { task, job: accepted.job.id, state: accepted.job.state, outfit: accepted.job.outfit || null };
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-output-'));
  try {
    const client = deps.imageService || createImageService({ store: { read: () => settings }, awaitOutput: true });
    const paths = [];
    for (const input of inputs) {
      const file = path.join(dir, `input-${paths.length}.${input.type}`);
      await fs.writeFile(file, input.bytes, { mode: 0o600 });
      paths.push(file);
    }
    const args = { prompt, resolution, size, n: count, ...imageProviderArgs(params) };
    const context = {
      settings,
      idempotencyKey: callId || revision,
      scope: `project:${projectId}`,
      metadata: { source: 'project_image', projectId, taskId: task, actor, operation, approvalId: callId || '' },
      outputDirectory: path.join(deps.projectRoot || os.tmpdir(), 'runtime/generated-images'),
    };
    const result = paths.length ? await client.edit({ ...args, image_paths: paths }, context) : await client.generate(args, context);
    const files = [];
    for (const output of result.outputs) {
      let bytes;
      if (output.path) bytes = await fs.readFile(output.path);
      else if (/^https?:\/\//u.test(output.url || '')) {
        const signal = AbortSignal.timeout(30000);
        try {
          const response = await fetch(output.url, { signal });
          if (!response.ok) throw workError(`供应商结果下载失败：HTTP ${response.status}`);
          bytes = Buffer.from(await response.arrayBuffer());
        } catch (error) {
          if (signal.aborted) throw workError('下载结果超过 30 秒，请按原生成记录核对，勿重复生成');
          throw error;
        }
      } else throw workError('成片没有保存在本机，也没有可下载的供应商地址');
      const file = await saveImage(deps, p, bytes, `image-${files.length + 1}`);
      const artifact = await deps.artifacts.publish({ ...author(p, task, actor), mediaId: file.file });
      files.push(resource(artifact));
    }
    return {
      task,
      files,
      runId: result.runId,
      model: result.model,
      requestedModel: result.requestedModel,
      quality: result.quality,
      ratio: result.ratio || result.size,
      resolution: result.resolution,
      usage: result.usage,
    };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
