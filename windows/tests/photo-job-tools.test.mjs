import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { listenRuntimeMcp } from '../server/external-assistant/runtime-mcp.mjs';
import { toolCall } from './fixtures/mcp-call.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('photo_job_list/get read a web-created project task and return the four image specifications', async t => {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-photo-tools-'));
  t.after(() => fs.rm(projectRoot, { recursive: true, force: true }));
  const job = {
    id: '11111111-1111-4111-8111-111111111111', projectId: 'allowed', taskId: '', source: 'web',
    state: 'ready', saveState: 'saved', ratio: '3:4', resolution: '4K', model: 'gpt-image-2.5-flare',
    quality: 'high', outputId: '22222222-2222-4222-8222-222222222222.png',
    outfit: { decision: 'group_reused', anchorId: '33333333-3333-4333-8333-333333333333.png', runId: 'run-outfit' },
    finalRunId: 'run-final', createdAt: '2026-12-19T00:00:00.000Z',
  };
  let uploads = 0;
  const routes = externalRoutes({
    conversationImageClient: {},
    imageCatalog: { listModels: async () => [] },
    lynnTasks: {
      list: async ({ projectId }) => projectId === 'allowed' ? [job] : [],
      get: async id => id === job.id ? job : null,
      readAsset: async id => {
        if (![job.outputId, job.outfit.anchorId].includes(id)) throw Error('missing');
        return png;
      },
      listOutfits: async ({ projectId }) => projectId === 'allowed' ? [{
        groupKey: '白色连衣裙', anchorId: job.outfit.anchorId, jobId: job.id, runId: job.outfit.runId,
        decision: 'group_generated', source: 'generated', evidence: '同一套白裙', references: ['hash-a'],
      }] : [],
    },
    media: { upload: async () => { uploads += 1; return { id: 'file-' + uploads, name: 'photo.png', mimeType: 'image/png' }; } },
    museMessages: { saveUpload() {}, submittedFile: () => null },
    modelDefaults: { read: async () => null },
    conversations: { listModels: async () => [], getModelSelection: async () => null },
    projectRoot,
    directory: { list: async () => ({ projects: [
      { projectId: 'allowed', name: 'Allowed', conversations: [], agentIds: [], rooms: [] },
      { projectId: 'other', name: 'Other', conversations: [], agentIds: [], rooms: [] },
    ] }) },
    events: { append: async () => {} },
  });
  const runtime = await listenRuntimeMcp(routes.runtimeServer);
  t.after(() => runtime.close());
  const { url, http_headers } = runtime.config('photo', () => ({ actor: '技术研发', runtime: true }))['mcp_servers.negus'];
  const call = async (name, args) => {
    const response = await fetch(url, {
      method: 'POST', headers: { ...http_headers, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: toolCall(name, args) }),
    });
    return (await response.json()).result;
  };
  const parse = result => JSON.parse(result.content[0].text);

  const listed = parse(await call('photo_job_list', { project: 'allowed' }));
  assert.equal(listed.jobs[0].job, job.id);
  assert.deepEqual(
    [listed.jobs[0].ratio, listed.jobs[0].resolution, listed.jobs[0].model, listed.jobs[0].quality],
    ['3:4', '4K', 'gpt-image-2.5-flare', 'high'],
  );
  const obtained = parse(await call('photo_job_get', { project: 'allowed', job: job.id }));
  assert.equal(obtained.files[0].file, 'file-1');
  assert.equal(obtained.outfitFile.file, 'file-2');
  assert.equal(obtained.runId, 'run-final');
  const outfits = parse(await call('photo_outfit_list', { project: 'allowed' }));
  assert.equal(outfits.outfits[0].anchor, job.outfit.anchorId);
  assert.equal(parse(await call('photo_job_list', { project: 'other' })).jobs.length, 0);
});
