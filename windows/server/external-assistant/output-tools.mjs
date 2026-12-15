import { z } from 'zod';
import fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { invoke } from './invoke.mjs';
import { maxUploadBytes } from '../media/attachment-limits.mjs';
import { imageSize } from 'image-size';
import { denied } from './access.mjs';
import { assistantSource, projectData } from './project-data.mjs';
import { createConfiguredImageClient } from '../image-generation/configured-image-client.mjs';
import { createImageSettingsStore, requireImageConnection } from '../image-generation/image-settings.mjs';
import { imageProviderArgs, imageProviderOptions, imageReferenceIndex } from '../image-generation/image-tool-inputs.mjs';
import { normalizeProviderImageSize } from '../image-generation/image-contract.mjs';

const author = (project, taskId, actor) => {
  const source = assistantSource(project, { actor });
  return { taskId, workProjectId: project.projectId, createdByAgent: source.actor.id, createdByName: source.actor.name };
};
const resource = ({ id, version, sourceMediaId, name, mimeType, size }) =>
  ({ artifact: id, version, file: sourceMediaId, name, mimeType, size });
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

export function registerOutputTools({ deps, register, id, records, workError, resolveTask, rooms }) {
  const write = (name, desc, fields, run) => register(name, desc, fields, run, false, true);
  const find = (p, artifact) => {
    const row = records(p).find(a => a.id === artifact);
    if (!row) throw denied();
    return row;
  };
  write('artifact_record', '登记项目文件或为本助手的成果提交新版，可关联本人在本项目群发布的消息。', {
    task: id, file: id, message: id.optional(), previous: id.optional(), expectedVersion: z.int().positive().optional(),
  }, async (a, p, _, ctx) => {
    const { roomId } = resolveTask(p, a.task);
    const identity = author(p, a.task, ctx.actor);
    const previous = a.previous && find(p, a.previous);
    if (previous && (previous.taskId !== a.task || previous.createdByAgent !== identity.createdByAgent
      || (a.message && previous.messageId && previous.messageId !== a.message))) throw denied();
    const messageId = a.message || previous?.messageId;
    let room;
    if (messageId) {
      const possible = roomId ? [{ id: roomId }] : rooms(p);
      room = possible.map(r => deps.roomDirectory.require(r.id))
        .find(r => r.getMessage(messageId)?.authorId === identity.createdByAgent);
      if (!room) throw denied();
    }
    await deps.readFile(p, a.file);
    const artifact = await deps.artifacts.publish({ ...identity, room, messageId, mediaId: a.file,
      artifactId: a.previous, expectedVersion: a.expectedVersion ?? previous?.currentVersion });
    return resource(artifact);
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
    task: id, brief: z.string().trim().min(1).max(160000), sourceRefs: z.array(id).max(4).default([]),
  }, async (a, p, _, ctx) => {
    resolveTask(p, a.task);
    const identity = author(p, a.task, ctx.actor);
    const html = await reportHtml(deps, p, a);
    if (Buffer.byteLength(html) > 5 * 1024 * 1024) throw workError('网页超过 5 MiB，请缩短正文或附件');
    const service = deps.webOutputs;
    const job = await service.createJob({ sourceMessageId: ctx.callId, agentId: identity.createdByAgent });
    try {
      await fs.writeFile(job.htmlFile, html, { flag: 'wx', mode: 0o600 });
      const { artifacts, pdfError } = await service.completeJob({ job, ...identity });
      return { task: a.task, outputs: artifacts.map(resource), pdf: pdfError ? 'failed' : 'ready' };
    } finally { service.abandonJob(job.jobId); }
  });

  register('list_image_models', '读取当前可用的图片模型和默认候选，可选查询价格，不生成图片。',
    { pricing: z.boolean().optional() }, async ({ pricing }) => {
      const client = deps.imageCatalog || createConfiguredImageClient({ store: deps.imageSettings });
      const models = await client.listModels();
      return { models, default_model: models[0] || null, ...(pricing ? await client.listPrices(models) : {}) };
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
    const { target, revision } = await prepareImages(deps, p, operation, params);
    const kind = { image_generate: '生成图片', image_edit: '编辑图片', photo_job: '照片工作台' }[operation];
    const summary = `${kind} · 任务 ${task} · 发送 ${files.length} 张原图，输出 ${count} 张 ${params.resolution} ${params.ratio || params.size || params.target_size || ''}${params.model ? ' · 模型 ' + params.model : ''} · ${params.prompt.slice(0, 500)}`;
    return deps.requestApproval(p, ctx, { operation, target, revision, summary, params });
  };
  write('image_generate', '申请向图片供应商发送提示词并生成项目成果，须本人批准。',
    { ...image, count: z.int().min(1).max(4).default(1) }, request('image_generate'));
  write('image_edit', '申请以项目图片为素材改图，须本人批准。',
    { ...image, inputs: z.array(id).min(1).max(6), aspect_source_image_index: imageReferenceIndex(6) }, request('image_edit'));
  write('photo_job_create', '申请在 Lynn 照片工作台处理 2 至 4 张项目照片，须本人批准。', {
    task: id, files: z.array(id).min(2).max(4),
    options: z.strictObject({ prompt, ratio: z.enum(['1:1','3:4','4:3','9:16','16:9','2.35:1']), resolution }),
  }, request('photo_job'));
  const photoJobs = async p => (await deps.approvals.list(p.projectId)).filter(row =>
    row.operation === 'photo_job' && row.execution?.state === 'completed' && row.execution.result?.job);
  register('photo_job_list','按本项目已获本人确认的工作台任务列出编号和实际状态',{
    task:id.optional(),offset:z.int().nonnegative().default(0),limit:z.int().min(1).max(30).default(10),
  },async(a,p)=>{
    if (a.task) resolveTask(p,a.task);
    const rows = (await photoJobs(p)).filter(row=>!a.task || row.execution.result.task===a.task);
    const jobs = [];
    for (const row of rows.slice(a.offset,a.offset+a.limit)) {
      const {job,task} = row.execution.result;
      resolveTask(p,task);
      const {state,saveState} = await lynn(deps,'jobs/'+job);
      jobs.push({job,task,state,saveState});
    }
    return {jobs,next:a.offset+a.limit<rows.length?a.offset+a.limit:null};
  });
  register('photo_job_get', '查询本项目工作台任务，保存完成后返回可用 file_read 读取的文件。', {
    job: z.uuid(),
  }, async ({ job }, p) => {
    const approval = (await photoJobs(p)).find(row => row.execution.result.job === job);
    if (!approval) throw denied();
    resolveTask(p, approval.execution.result.task);
    const { state, saveState } = await lynn(deps, 'jobs/' + job);
    const files = [];
    if (state === 'ready' && saveState === 'saved') {
      const bytes = await lynn(deps, 'assets/' + job + '.png');
      files.push(await saveImage(deps, p, bytes, 'lynn-' + job));
    }
    return { job, state, saveState, files };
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

async function prepareImages(deps, p, operation, params) {
  const settings = await (deps.imageSettings || createImageSettingsStore()).read();
  const entry = settings.configurations.find(v => v.id === settings.defaultId);
  if (!entry) throw Object.assign(Error('请先选择默认图片供应商'), { publicWorkError: true });
  const { baseUrl } = requireImageConnection(entry);
  const inputs = [];
  for (const id of params.files) {
    const bytes = await deps.readFile(p, id);
    if (bytes.length > maxUploadBytes) throw denied();
    inputs.push({ bytes, type: imageType(bytes), hash: digest(bytes) });
  }
  const target = new URL(baseUrl).origin;
  const revision = digest(JSON.stringify([p.projectId, operation, params, inputs.map(i => i.hash),
    settings.revision, entry.id, baseUrl, entry.model, process.env.NEGUS_FAST_IMAGE_MODEL, process.env.NEGUS_IMAGE_PROVIDER_MODE]));
  return { inputs, settings, revision, target };
}

// The independent workbench owns its queue and files. Only these fixed paths
// are reached, with UUIDs allocated here after approval.
function lynn(deps, route, body, snapshot) {
  const handler = (req, res, url) => deps.lynnRoutes(req, res, url, snapshot);
  return invoke(handler, '/api/apps/lynn/api/' + route, { body, binary: route.startsWith('assets/') });
}

export async function executeOutput(deps, { projectId, actor, params, operation, revision, target }) {
  const p = (await deps.directory.list()).projects.find(v => v.projectId === projectId);
  if (!p || !['image_generate','image_edit','photo_job'].includes(operation)) throw denied();
  projectData(deps).resolveTask(p, params.task);
  const prepared = await prepareImages(deps, p, operation, params);
  if (prepared.revision !== revision || prepared.target !== target) throw denied();
  const { inputs, settings } = prepared;
  const { prompt, task, resolution, ratio, count, size } = params;
  if (operation === 'photo_job') {
    const images = [];
    for (const input of inputs) images.push((await lynn(deps, 'uploads', input.bytes)).id);
    const body = { id: randomUUID(), images, prompt, ratio, resolution };
    const job = await lynn(deps, 'jobs', body, settings);
    return { task, job: job.id, state: job.state };
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-output-'));
  try {
    const client = createConfiguredImageClient({ store: { read: () => settings }, outputDirectory: dir, awaitOutput: true });
    const paths = [];
    for (const input of inputs) {
      const file = path.join(dir, `input-${paths.length}.${input.type}`);
      await fs.writeFile(file, input.bytes, { mode: 0o600 });
      paths.push(file);
    }
    const args = { prompt, resolution, size, n: count, ...imageProviderArgs(params) };
    const result = paths.length ? await client.edit({ ...args, image_paths: paths }) : await client.generate(args);
    const files = [];
    for (const output of result.outputs) {
      const file = await saveImage(deps, p, await fs.readFile(output.path), `image-${files.length + 1}`);
      const artifact = await deps.artifacts.publish({ ...author(p, task, actor), mediaId: file.file });
      files.push(resource(artifact));
    }
    return { task, files };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
