import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { createImageService } from '../server/image-generation/image-service.mjs';
import { createLynnWorkbenchRoutes, resolveLynnProjectId } from '../server/image-generation/lynn-workbench-routes.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { executeOutput, prepareImages } from '../server/external-assistant/output-tools.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH1sAAAAASUVORK5CYII=', 'base64');

test('non-Lynn routes do not load or depend on the external workbench repository', async () => {
  const workbench = createLynnWorkbenchRoutes({ imageService: {}, root: '/missing-lynn-root' });
  assert.equal(await workbench.route({}, {}, new URL('http://localhost/api/project')), false);
  assert.equal(await workbench.route({}, {}, new URL('http://localhost/api/version')), false);
});

test('web tasks use the canonical personal project id that MCP can query', async () => {
  const id = await resolveLynnProjectId({
    directory: { list: async () => ({ projects: [
      { projectId: 'project:personal:negus', kind: 'personal', root: '/srv/negus' },
      { projectId: 'project:business:other', kind: 'business', root: '/srv/other' },
    ] }) },
    projectRoot: '/srv/negus',
    fallback: 'negus',
  });
  assert.equal(id, 'project:personal:negus');
});

// The photo task code lives in its own repository beside this one.
const lynnRoot = process.env.NEGUS_LYNN_ROOT || path.resolve(import.meta.dirname, '../../../lynn-photo-workbench');

test('web and MCP share one photo task, and chat/project/skill all use the configured image service', async t => {
  if (!await fs.access(lynnRoot).then(() => true, () => false)) {
    t.skip(`lynn-photo-workbench is missing at ${lynnRoot}. Set NEGUS_LYNN_ROOT to run this integration test.`);
    return;
  }
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-image-flow-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const stateFile = path.join(root, 'runtime/image-runs.json');
  const settings = {
    revision: 'config-1', defaultId: 'cfg',
    configurations: [{
      id: 'cfg', name: 'Saved', baseUrl: 'https://example.test/v1', groupKey: 'secret',
      model: 'gpt-image-2.5-flare', quality: 'high',
    }],
  };
  const seen = [];
  const adapter = () => {
    const submit = async request => {
      seen.push({ request, optionsDirectory: request.outputDirectory });
      const directory = request.outputDirectory || path.join(root, 'runtime/generated-images');
      await fs.mkdir(directory, { recursive: true });
      const file = path.join(directory, `fixture-${seen.length}.png`);
      await fs.writeFile(file, png);
      return {
        model: request.model, outputs: [{ path: file, mimeType: 'image/png', width: 1, height: 1, saveState: 'saved' }],
        usage: { images: 1 }, timings: { provider_response_ms: 5 },
      };
    };
    return { generate: submit, edit: submit };
  };
  const imageService = createImageService({
    store: { read: async () => settings }, stateFile, outputDirectory: path.join(root, 'runtime/generated-images'),
    createClient: adapter,
  });

  const dataDir = path.join(root, 'lynn/data/mobile');
  const cardPath = path.join(root, 'card.png');
  await fs.writeFile(cardPath, png);
  const lynn = createLynnWorkbenchRoutes({
    imageService, projectId: 'allowed', root: lynnRoot, dataDir, cardPath,
  });
  const webServer = http.createServer(async (request, response) => {
    if (!await lynn.route(request, response, new URL(request.url, 'http://localhost'))) {
      response.writeHead(404); response.end();
    }
  });
  await new Promise(resolve => webServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => webServer.close(resolve)));
  const web = `http://127.0.0.1:${webServer.address().port}/api/apps/lynn/api/`;
  const upload = async () => {
    const response = await fetch(web + 'uploads', { method: 'POST', body: png });
    const data = await response.json();
    assert.equal(response.status, 201, JSON.stringify(data));
    return data.id;
  };
  const jobId = randomUUID();
  const job = {
    id: jobId, persona: 'default', reference: await upload(), outfit_group: '白色连衣裙',
    outfit_evidence: '同一套服装', prompt: '保持人物身份并换上指定服装', ratio: '3:4', resolution: '4K',
  };
  const createdResponse = await fetch(web + 'jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job) });
  assert.equal(createdResponse.status, 202, await createdResponse.text());
  let ready;
  for (let index = 0; index < 200; index++) {
    ready = await (await fetch(web + 'jobs/' + jobId)).json();
    if (ready.state === 'ready' || ready.state === 'failed') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(ready.state, 'ready');
  assert.deepEqual([ready.ratio, ready.resolution, ready.model, ready.quality], ['3:4', '4K', 'gpt-image-2.5-flare', 'high']);
  assert.equal(ready.outfit.decision, 'group_generated');
  assert.ok(ready.outfit.runId);
  assert.ok(ready.finalRunId);

  const routes = externalRoutes({
    imageService, lynnTasks: lynn.tasks,
    media: { upload: async () => ({ id: 'file-1', name: 'photo.png', mimeType: 'image/png' }) },
    museMessages: { saveUpload() {}, submittedFile: () => null },
    modelDefaults: { read: async () => null },
    conversations: { listModels: async () => [], getModelSelection: async () => null },
    projectRoot: root,
    directory: { list: async () => ({ projects: [{ projectId: 'allowed', name: 'Allowed', conversations: [], agentIds: [], rooms: [] }] }) },
    events: { append: async () => {} },
  });
  const runtime = await listenRuntimeMcp(routes.runtimeServer);
  t.after(() => runtime.close());
  const invoke = async (identityKey, identity, name, args) => {
    const config = runtime.config(identityKey, () => identity)['mcp_servers.negus'];
    const response = await fetch(config.url, {
      method: 'POST', headers: { ...config.http_headers, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: toolCall(name, args) }),
    });
    return (await response.json()).result;
  };
  const parse = result => JSON.parse(result.content[0].text);
  const projectIdentity = { actor: '技术研发', runtime: true };
  const nativeIdentity = { actor: '技术研发', runtime: true, nativeTools: true, threadIds: ['thread-1'] };
  const listed = parse(await invoke('project', projectIdentity, 'photo_job_list', { project: 'allowed' }));
  assert.equal(listed.jobs[0].job, jobId);
  assert.deepEqual(
    [listed.jobs[0].ratio, listed.jobs[0].resolution, listed.jobs[0].model, listed.jobs[0].quality],
    ['3:4', '4K', 'gpt-image-2.5-flare', 'high'],
  );
  const fetched = parse(await invoke('project', projectIdentity, 'photo_job_get', { project: 'allowed', job: jobId }));
  assert.equal(fetched.files[0].file, 'file-1');
  assert.equal(fetched.runId, ready.finalRunId);

  const chatFile = path.join(root, 'chat-input.png');
  await fs.writeFile(chatFile, png);
  const chatIdentity = await invoke('native', nativeIdentity, 'edit_image', { prompt: '修改背景', image_paths: [chatFile] });
  assert.equal(chatIdentity.isError, undefined);
  assert.equal(chatIdentity.structuredContent.model, 'gpt-image-2.5-flare');
  assert.equal(chatIdentity.structuredContent.quality, 'high');

  const skill = await imageService.edit(
    { prompt: '生成测试图', image_paths: [chatFile], resolution: '1K', size: '1:1' },
    { scope: 'negus-image-skill', metadata: { source: 'negus-image-skill' } },
  );
  assert.equal(skill.quality, 'high');

  const project = { projectId: 'allowed', name: 'Allowed', conversations: [], agentIds: [], rooms: [] };
  const task = { id: 'task-1', kind: 'assistant', workProjectId: 'allowed', source: {}, runtime: {} };
  const projectDeps = {
    imageService, lynnTasks: lynn.tasks, projectRoot: root,
    directory: { list: async () => ({ projects: [project] }) },
    tasks: { taskById: () => task, tasks: () => [task] },
    artifacts: {
      list: () => [],
      publish: async value => ({ id: 'artifact-1', version: 1, sourceMediaId: value.mediaId, name: 'image.png', mimeType: 'image/png', size: png.length }),
    },
    saveFile: async (_project, bytes, name) => ({ file: 'project-file-1', name, size: bytes.length, mimeType: 'image/png' }),
    readFile: async () => png,
  };
  const params = { task: 'task-1', files: [], count: 1, prompt: '项目图片', size: '3:4', resolution: '2K' };
  const prepared = await prepareImages(projectDeps, project, 'image_generate', params);
  const projectResult = await executeOutput(projectDeps, {
    projectId: 'allowed', actor: '技术研发', params, operation: 'image_generate',
    revision: prepared.revision, target: prepared.target, callId: 'project-approval-1',
  });
  assert.equal(projectResult.model, 'gpt-image-2.5-flare');
  assert.equal(projectResult.quality, 'high');
  assert.equal(projectResult.files[0].file, 'project-file-1');

  const photoParams = {
    task: 'task-1', files: ['project-reference'], count: 1,
    prompt: '用同一套服装生成仿拍', ratio: '3:4', resolution: '4K', quality: 'medium',
    outfit_group: 'MCP 同组白裙', outfit_evidence: '项目图片属于同一套服装',
  };
  const photoPrepared = await prepareImages(projectDeps, project, 'photo_job', photoParams);
  const photoResult = await executeOutput(projectDeps, {
    projectId: 'allowed', actor: '技术研发', params: photoParams, operation: 'photo_job',
    revision: photoPrepared.revision, target: photoPrepared.target, callId: 'photo-approval-1',
  });
  assert.equal(photoResult.state, 'queued');
  let mcpCreated;
  for (let index = 0; index < 200; index++) {
    mcpCreated = await lynn.tasks.get(photoResult.job);
    if (mcpCreated.state === 'ready' || mcpCreated.state === 'failed') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(mcpCreated.state, 'ready');
  assert.equal(mcpCreated.source, 'photo_job');
  assert.equal(mcpCreated.approvalId, 'photo-approval-1');
  assert.equal(mcpCreated.quality, 'medium');
  assert.equal(mcpCreated.outfit.personaHash, ready.outfit.personaHash);
  assert.equal(mcpCreated.outfit.layout, 'flat-lay');
  assert.equal((await (await fetch(web + 'jobs/' + photoResult.job)).json()).finalRunId, mcpCreated.finalRunId);
  await assert.rejects(lynn.tasks.defaultPersona('another-project'), { statusCode: 403 });

  const runs = await imageService.listRuns();
  assert.ok(runs.some(run => run.metadata.source === 'chat_image'));
  assert.ok(runs.some(run => run.metadata.source === 'negus-image-skill'));
  assert.ok(runs.some(run => run.metadata.source === 'project_image' && run.runId === projectResult.runId));
  assert.equal(runs.filter(run => run.metadata.stage === 'outfit').length, 2);
});
