// Opt-in only. Uses the configured model for three calls on synthetic data.
// Run from the install root with Node 24 and NEGUS_DOT_LIVE=1.
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createModelProviderService } from '../server/models/model-provider-service.mjs';
import { loadTaskRoutingPolicy, backgroundTaskRoute } from '../server/tasks/model-policy.mjs';
import { ongoingFixture } from './fixtures/dot-ongoing-fixture.mjs';

if (process.env.NEGUS_DOT_LIVE === '1') await verifyDraft();

async function verifyDraft() {
  const root = await mkdtemp(path.join(tmpdir(), 'negus-dot-live-'));
  let service, f;
  try {
    const runtimeRoot = path.join(root, 'runtime/model-providers');
    await mkdir(runtimeRoot, {recursive:true});
    await copyFile('runtime/model-providers/model-catalog.json', path.join(runtimeRoot, 'model-catalog.json'))
      .catch(err => { if (err.code !== 'ENOENT') throw err; });
    const policy = await loadTaskRoutingPolicy({file:path.resolve('runtime/model-routing.json')});
    service = createModelProviderService({projectRoot:root, runtimeRoot});
    const route = await backgroundTaskRoute(service, policy);
    assert.equal(route.model, policy.defaultModel.split('::').at(-1));
    assert.equal(route.modelProviderId, policy.defaultProviderId);
    const stages = [];
    const provider = { ...service, async complete(selection, options) {
      const data = JSON.parse(options.input);
      assert(!options.input.includes('private-proof'));
      assert.equal(selection.modelProviderId, route.modelProviderId);
      assert.equal(selection.model, route.model);
      stages.push(data.task ? 'verify' : data.work ? 'draft' : 'decide');
      assert(stages.length <= 3, '超过验收调用预算');
      return service.complete(selection, options);
    }};
    f = await ongoingFixture({provider, route});
    const project = 'work', total = randomInt(65, 88), remaining = randomInt(11, 23);
    const text = '借阅卡发放清单。总数 ' + total + ' 张，今天已领取 ' + (total - remaining) + ' 张。只开放周三下午领取剩余借阅卡。';
    const upload = await f.connect();
    const {file} = await upload('file_upload', {project, requestId:'library-data',
      attachment:{name:'library.txt', mimeType:'text/plain', base64:Buffer.from(text).toString('base64')}});
    const assistant = await f.connect('runtime');
    const goal = '请就附件 library.txt 的借阅卡发放情况，先交给独立的后台草稿任务写一份中文内部简报。等草稿回来，您再对照附件核算总数、已领取和剩余数量，交付含这三个阿拉伯数字和领取时段的短稿，核验通过后保存为项目成果并结束。仅使用该文件作为依据，不对外发送。';
    const {item} = await assistant('dot_ongoing_create', {project, goal, requestId:'library',
      watchChanges:false, startsAt:new Date(Date.parse(f.at) + 60_000).toISOString(),
      files:[file], delegation:true, saveArtifact:true});
    await f.disconnect();
    f.setActive(false);
    assert.equal(stages.length, 0);
    f.advance(60_000);
    const deadline = Date.now() + 200_000;
    let current;
    do {
      await f.delay(250);
      current = (await f.json('/api/dot/ongoing?item=' + item.id)).items[0];
      assert(!current.error, current.error);
    } while (current.state === 'active' && Date.now() < deadline);
    assert.deepEqual(stages, ['decide','draft','verify']);
    assert.equal(current.state, 'completed');
    assert.equal(current.results.length, 1);
    const [result] = current.results;
    assert.equal(result.verified, true);
    assert(result.evidence.some(e => e.id === file));
    const task = f.task(result.taskId);
    assert.equal(task.state, 'completed');
    assert.equal(task.source.threadId, f.main);
    for (const number of [total, total - remaining, remaining]) assert(result.text.includes(String(number)));
    assert.match(result.text, /(?:周三|星期三).*下午/);
    await f.restart();
    const read = await f.connect();
    const after = await read('dot_ongoing_list', {project, item:item.id});
    assert.deepEqual(after.items[0].results, current.results);
    const artifacts = await read('artifact_list', {project});
    assert.equal(artifacts.artifacts.filter(a => a.taskId === task.id).length, 1);
    const bytes = await read('file_read', {project, file:result.artifact.file});
    assert.equal(Buffer.from(bytes.content, 'base64').toString(), result.text);
    const api = await f.json('/api/session?view=1&threadId=' + f.main + '&conversationId=' + f.conversationId);
    const history = await read('message_list', {project, thread:f.main});
    for (const list of [api.session.messages, history.messages])
      assert.deepEqual(list.filter(m => m.authorName === 'Dot').map(m => m.text), [result.text]);
    assert.equal(f.preview().cachedPreview.text, result.text.slice(0,260));
    assert.equal(stages.length, 3);
    console.log(JSON.stringify({passed:true, model:route.model, fixture:'isolated project, original conversation and clock',
      input:text, disconnectedBeforeStart:true, stages, verified:result.verified, taskState:task.state,
      result:result.text, singleReportAfterRestart:true, sameFileAndHistory:true}, null, 2));
  } finally {
    await f?.close();
    service?.close();
    await rm(root,{recursive:true,force:true});
  }
}
