import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'vite';
import { createCcSwitchConfigService } from '../../windows/server/models/cc-switch-config-service.mjs';
import { createSystemRoutes } from '../../windows/server/http/system-routes.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = await mkdtemp(path.join(os.tmpdir(), 'active-model-browser-'));
const database = path.join(root, 'fixture.db');
const config = createCcSwitchConfigService({ database });
const {id} = await config.save({ name:'共享夹具', model:'A', reasoningEffort:'high', baseUrl:'https://fixture.invalid', apiKey:'fixture' });
const db = new DatabaseSync(database);
db.exec('UPDATE providers SET is_current=1');
const row = () => db.prepare('SELECT * FROM providers').get();
const original = row();
let failSync = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  assert(String(url).startsWith('https://fixture.invalid/'));
  if (String(url).endsWith('/models')) return Response.json({data:[{id:'A'},{id:'B'}]});
  assert.equal(JSON.parse(opts.body).model,'B'); return new Response('',{status:503});
};
const routes = createSystemRoutes({ projectRoot:root, fushengUsage:{readChannelRatios:async()=>({})}, modelProviders:{sharedConfig:config,
  refreshShared: async () => { if (failSync) { failSync=false; throw Error('fixture sync'); } } } });
globalThis.fetch = realFetch;
const uiRoot = fileURLToPath(new URL('../',import.meta.url));
const server = await createServer({root:uiRoot, configFile:false, esbuild:{jsx:'automatic'}, server:{host:'127.0.0.1',port:0},plugins:[{
  name:'isolated-api',configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if (!req.url.startsWith('/api/')) return next();
    try { if (!await routes(req,res,new URL(req.url,'http://localhost'))) throw Error('Unexpected endpoint'); }
    catch(e){res.writeHead(e.statusCode||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
  });}
}]});
const browser=await chromium.launch({channel:'chrome'});
try {
  await server.listen();
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.route('**/fixture.html',r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/validation/active-model.fixture.tsx"></script>'}));
  page.on('dialog',d=>d.accept());
  await page.goto(server.resolvedUrls.local[0]+'fixture.html');
  const button=name=>page.getByRole('button',{name,exact:true});
  const open=async()=>{await button('操作 共享夹具').click();await page.getByRole('menuitem',{name:'编辑',exact:true}).click();};
  const model=page.getByLabel('默认模型',{exact:true});
  await open();
  if (process.env.CASE === 'write-error') {
    db.exec("CREATE TRIGGER fixture_disk_error BEFORE UPDATE ON providers BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END");
    await model.fill('B'); await button('保存').click();
    await page.getByRole('alert').filter({hasText:'数据库操作失败'}).waitFor();
    assert.equal(await model.inputValue(),'B'); assert.deepEqual(row(),original);
    console.log('PASS Chrome: failed SQLite UPDATE rolled back; editor retains draft B, stored A');
  } else {
    assert(await page.getByLabel('API 地址').isDisabled());
    await button('查询模型').click();
    await page.getByLabel('查询到的模型').selectOption('B');
    assert.equal(await model.inputValue(),'B');
    assert.equal(await page.getByLabel('默认思考等级').inputValue(),'high');
    await button('测试 · B').click();
    await page.getByRole('alert').filter({hasText:'503'}).waitFor();
    await button('返回').click();
    assert.deepEqual(row(),original);
    await open(); assert.equal(await model.inputValue(),'A'); await model.fill('B');
    db.exec("UPDATE providers SET notes='CC Switch concurrent edit'");
    const concurrent = row();
    await button('保存').click();
    await page.getByRole('alert').filter({hasText:'配置已被其他程序修改'}).waitFor();
    assert.equal(await model.inputValue(),'B'); assert.deepEqual(row(),concurrent);
    await button('返回').click();
    // Reload list metadata without invoking supplier catalog refresh.
    await Promise.all([page.waitForResponse(r=>r.url().includes('/api/model-channels?refresh=1')),
      page.evaluate(()=>window.dispatchEvent(new Event('negus-channels-updated')))]);
    await open(); await model.fill('B');
    const writes=[];
    page.on('request',r=>{if(r.method()==='POST') writes.push(r.postDataJSON());});
    await page.route('**/api/model-channels',async r=>{
      if(r.request().method()==='POST') {
        // Trigger a sync failure only after the DB transaction has committed.
        const first=config.save;
        config.save=async body=>{const result=await first(body);failSync=true;config.save=first;return result;};
      }
      await r.continue();
    });
    await button('保存').click();
    await page.getByRole('status').filter({hasText:'已保存；同步失败'}).waitFor();
    assert.equal(writes.length,1);
    assert.deepEqual(Object.keys(writes[0]).sort(),['action','expectedVersion','id','model']);
    assert.equal(writes[0].id,id);
    assert.equal(row().notes,concurrent.notes);
    await open(); assert.equal(await model.inputValue(),'B');
    assert.equal(await page.getByLabel('默认思考等级').inputValue(),'high');
    assert.equal((await readdir(path.join(root,'backups'))).length,2);
    console.log('PASS Chrome: query/select/503/cancel no write; stale form rejected, draft B retained; saved B after sync failure, reopened B/high, concurrent CC Switch note retained');
  }
} finally { await browser.close();await server.close();db.close();await rm(root,{recursive:true,force:true}); }
