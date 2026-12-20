import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { realpathSync, existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import sharp from 'sharp';
import { createMediaService } from '../../windows/server/media/media-service.mjs';
import { createMediaRoutes } from '../../windows/server/media/routes.mjs';

const ui = new URL('..', import.meta.url).pathname;
const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const { chromium } = require(require.resolve('playwright', { paths: [ui, homedir()+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node'] }));
const browser = await chromium.launch({ channel: 'chrome' });
after(() => browser.close());

async function bundle(before) {
  const { outputFiles } = await require('esbuild').build({
    stdin: { contents: `
      import { createRoot } from 'react-dom/client';
      import { ContentRenderer } from './shared/features/conversations/rendering/ContentRenderer';
      import { rememberSentImage, moveSentImages } from './shared/features/attachments/data/sentImagePreviews';
      window.rememberSentImage = rememberSentImage;
      window.moveSentImages = moveSentImages;
      const root = createRoot(document.querySelector('main'));
      const original = Image.prototype.decode;
      window.decoded = [];
      Image.prototype.decode = async function () {
        await original.call(this);
        window.decoded.push({ src: this.getAttribute('src'), width: this.naturalWidth, at: performance.now() });
      };
      window.render = (source, hidden, key='fixture', submissionId) => root.render(source ?
        <section key={key} hidden={hidden}>
          <div id="spacer" style={{height: 1500}} />
          <ContentRenderer threadId={key} message={{id:'sample', role:submissionId?'user':'assistant', submissionId, text:'', blocks:(Array.isArray(source)?source:[source]).map((item,i)=>typeof item==='string'?{id:'image-'+i,type:'image',source:item,alt:'sample'}:{id:'image-'+i,alt:'sample',...item})}} />
          <div style={{height:500}} />
        </section> : null);
    `, loader: 'tsx', resolveDir: ui },
    bundle: true, write: false, outfile: 'fixture.js', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: before ? [{ name: 'before-snapshot', setup(build) {
      build.onLoad({ filter: /\/(RenderedImage\.tsx|usePreviewUrls\.ts|ContentRenderer\.tsx|ContentRenderer\.module\.css)$/ }, args => {
        const file = join(before, args.path.split('/').pop());
        if (existsSync(file)) return { contents: readFileSync(file, 'utf8'), loader: args.path.endsWith('.css') ? 'local-css' : args.path.endsWith('.tsx') ? 'tsx' : 'ts', resolveDir: join(ui,'shared/features/conversations/rendering') };
      });
    } }] : [],
  });
  return Object.fromEntries(outputFiles.map(file => [file.path.endsWith('.css') ? 'css' : 'js', file.text]));
}

const current = await bundle();
const before = process.env.NEGUS_IMAGE_BASELINE && await bundle(process.env.NEGUS_IMAGE_BASELINE);
const layoutBefore = process.env.NEGUS_IMAGE_LAYOUT_BASELINE && await bundle(process.env.NEGUS_IMAGE_LAYOUT_BASELINE);
const html = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>main{height:220px;overflow:auto} body{margin:0}</style><link rel="stylesheet" href="/fixture.css"><main></main><script src="/fixture.js"></script>';
const id = 'a'.repeat(32), otherId = 'b'.repeat(32);
const path = '/api/media/' + id, other = '/api/media/' + otherId;
const thumbnail = source => source + '?preview=1';
const display = source => source + '?preview=display';
const pair = { thumbnail: 'https://cos.example/thumb', display: 'https://cos.example/display' };
const photo = await sharp({ create: { width: 2304, height: 1152, channels: 3, background: 'blue' } })
  .composite([{ input: Buffer.from('<svg width="2304" height="1152"><path stroke="orange" stroke-width="17" d="M0 0L2304 1152M500 0L1800 1152M1000 0L1400 1152"/></svg>') }]).png().toBuffer();
const images = Object.fromEntries(await Promise.all([320,2048].map(async width => [width, await sharp(photo).resize(width).webp().toBuffer()])));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const render = (page, source, hidden=false, key='fixture', submissionId) => page.evaluate(args => window.render(...args), [source, hidden, key, submissionId]);
const scroll = (page, top) => page.locator('main').evaluate((list, y) => { list.scrollTop = y; }, top);
const button = page => page.getByRole('button', { name:'查看大图：sample' });
const dialog = page => page.getByRole('dialog');
const close = page => page.getByRole('button', { name:'关闭大图' }).click();
const decoded = (page, source) => page.waitForFunction(url => window.decoded.some(image => image.src === url && image.width === 2048), source);

async function mockPage(t, width, handlers, assets = current) {
  const page = await browser.newPage({ viewport:{ width, height:760 } });
  t.after(() => page.close());
  const requests = [], plans = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:html });
    if (url.pathname === '/fixture.js') return route.fulfill({ contentType:'text/javascript', body:assets.js });
    if (url.pathname === '/fixture.css') return route.fulfill({ contentType:'text/css', body:assets.css });
    if (url.pathname === '/api/media/previews') {
      const ids = route.request().postDataJSON().ids;
      plans.push(ids);
      return route.fulfill({ json: await handlers.plan(ids) });
    }
    if (route.request().resourceType() !== 'image') return route.fulfill({ json:{} });
    const source = url.origin === 'https://isolated.example' ? url.pathname+url.search : url.href;
    requests.push(source);
    const status = await handlers.image?.(source) || 200;
    return route.fulfill({ status, contentType:'image/webp', body:status === 200 ? images[source.includes('display') ? 2048 : 320] : 'unavailable' });
  });
  await page.goto('https://isolated.example/');
  return { page, requests, plans };
}

for (const width of [1280,390]) test(`Chrome ${width}px:进屏发两档，在途及已解码大图只请求一次`, async t => {
  const imageGate = deferred(), planGate = deferred();
  const { page, requests, plans } = await mockPage(t, width, {
    plan: () => planGate.promise,
    image: source => source === display(path) ? imageGate.promise : undefined,
  });
  await render(page, null);
  await render(page, path, true);
  await page.locator('main section[hidden]').waitFor({state:'attached'});
  assert.deepEqual([requests,plans],[[],[]]);
  await render(page, path);
  await button(page).waitFor();
  assert.ok((await button(page).boundingBox()).height > 0);
  await delay(120);
  assert.deepEqual([requests,plans],[[],[]]);
  const firstLarge = page.waitForRequest(request => request.url().endsWith(display(path)));
  await scroll(page,1450);
  await firstLarge;
  await page.waitForFunction(() => document.querySelector('main img')?.naturalWidth === 320);
  assert.equal(await button(page).locator('img').getAttribute('src'), thumbnail(path));
  await button(page).click();
  await dialog(page).getByRole('status').getByText('正在加载大图…').waitFor();
  assert.equal(requests.filter(url => url === display(path)).length,1);
  const planned = page.waitForResponse(response => response.url().endsWith('/api/media/previews'));
  planGate.resolve({ [id]:pair });
  await planned;
  assert.deepEqual(plans,[[id]]);
  imageGate.resolve(200);
  await decoded(page,display(path));
  const large = dialog(page).locator('img');
  assert.equal(await large.getAttribute('src'),display(path));
  await large.evaluate(node => { window.firstDisplay = node; });
  await close(page);
  await dialog(page).waitFor({state:'hidden'});
  await button(page).click();
  assert.equal(await large.evaluate(node => node === window.firstDisplay),true);
  assert.deepEqual(requests,[thumbnail(path),display(path)]);
});

test('39 张缺尺寸图片只批量请求进屏部分；失败的缩略图独立使用迟到候选', async t => {
  const late = deferred();
  const { page, requests, plans } = await mockPage(t,390,{
    plan: async ids => { await late.promise; return Object.fromEntries(ids.map(key => [key,pair])); },
    image: source => source === thumbnail(path) ? 422 : undefined,
  });
  const sources = [path,...Array.from({length:38},(_,i) => '/api/media/' + (i+1).toString(16).padStart(32,'0'))];
  await render(page,sources);
  await button(page).first().waitFor();
  await scroll(page,1330);
  await decoded(page,display(path));
  const actual = await page.locator('main button').evaluateAll(nodes => {
    const clip = document.querySelector('main').getBoundingClientRect();
    return nodes.filter(node => { const rect = node.getBoundingClientRect(); return rect.top < clip.bottom && rect.bottom > clip.top; }).length;
  });
  assert.ok(actual > 1 && actual < 39);
  late.resolve();
  await page.waitForFunction(url => document.querySelector('main button img')?.src === url,pair.thumbnail);
  const plannedIds = new Set(plans.flat());
  assert.ok(plannedIds.has(id) && plannedIds.size < 39 && !plannedIds.has(sources.at(-1).split('/').at(-1)));

  await button(page).first().click();
  assert.equal(await dialog(page).locator('img').getAttribute('src'),display(path));
  assert.ok(!requests.includes(pair.display));
});

test('旧来源响应被丢弃，屏外停止轮询，缩略图失败时大图仍可点开', async t => {
  const oldPoll = deferred();
  const { page, requests, plans } = await mockPage(t,390,{
    plan: ids => ids[0] === id ? oldPoll.promise : { [otherId]:{ warming:true } },
    image: source => source === thumbnail(other) ? 422 : undefined,
  });
  await render(page,path);
  await button(page).waitFor();
  const oldRequest = page.waitForRequest(request => request.url().endsWith('/api/media/previews'));
  await scroll(page,1450);
  await oldRequest;
  await scroll(page,0);
  await render(page,other);
  await page.waitForFunction(() => !document.querySelector('main img'));
  oldPoll.resolve({ [id]:pair });
  await delay(80);
  assert.deepEqual(plans,[[id]]);
  await scroll(page,1450);
  await decoded(page,display(other));
  await button(page).click();
  assert.equal(await dialog(page).locator('img').getAttribute('src'),display(other));
  await close(page);
  await dialog(page).waitFor({state:'hidden'});
  await scroll(page,0);
  await delay(160);
  const count = plans.length;
  await delay(1200);
  assert.equal(plans.length,count);
  assert.ok(!requests.includes(pair.thumbnail) && !requests.includes(pair.display));
});

test('桌面和窄屏的单图、多图与图片文件卡边界框沿用旧布局', {skip:!layoutBefore}, async t => {
  const rows = [path, Array.from({length:6}, (_,i) => '/api/media/' + (i+1).toString(16).padStart(32,'0')),
    {type:'file',source:path,file:{name:'sample',mimeType:'image/webp',width:320,height:160}}];
  for (const width of [1280,390]) {
    const boxes = [];
    for (const asset of [layoutBefore,current]) {
      const {page} = await mockPage(t,width,{plan:()=>({})},asset);
      const result = [];
      for (let i=0;i<rows.length;i++) {
        await render(page,rows[i],false,'layout-'+i);
        const controls = page.locator('main button');
        await controls.first().waitFor({state:'attached',timeout:2000});
        await scroll(page,1500);
        await page.waitForFunction(() => {
          const images = [...document.querySelectorAll('main button img')];
          return images.length === document.querySelectorAll('main button').length && images.every(img => img.naturalWidth > 0);
        }, null, {timeout:2500});
        result.push(await controls.evaluateAll(nodes => nodes.map(node => {
          const row = node.parentElement.getBoundingClientRect();
          const rect = node.getBoundingClientRect();
          return [rect.x-row.x,rect.y-row.y,rect.width,rect.height];
        })));
      }
      boxes.push(result);
      await page.close();
    }
    assert.deepEqual(boxes[1],boxes[0]);
    t.diagnostic(`${width}px: ${JSON.stringify(boxes[1])}`);
  }
});

test('发送中的本地图进屏后显示，源接替后等待服务器图，卸载才释放已被缓存淘汰的预览', async t => {
  const serverThumb = deferred();
  const { page, requests } = await mockPage(t,390,{
    plan: () => ({}),
    image: source => source === thumbnail(path) ? serverThumb.promise : undefined,
  });
  await page.evaluate(() => {
    const NativeObserver = window.IntersectionObserver;
    window.heldIntersections = [];
    window.IntersectionObserver = class extends NativeObserver {
      constructor(callback, options) {
        super((entries, observer) => {
          if (window.holdIntersections) window.heldIntersections.push(() => callback(entries, observer));
          else callback(entries, observer);
        }, options);
      }
    };
  });
  const blob = await page.evaluate(bytes => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], {type:'image/webp'}));
    window.rememberSentImage('pending',0,url,bytes.length);
    return url;
  }, [...images[320]]);
  await render(page,blob,false,'fixture','pending');
  await button(page).waitFor();
  assert.equal(await button(page).locator('img').count(),0);
  await scroll(page,1450);
  await page.waitForFunction(url => document.querySelector('main img')?.src === url && document.querySelector('main img')?.naturalWidth === 320,blob);
  const bubble = button(page);
  const firstCommit = await page.evaluate(() => new Promise(resolve => {
    window.holdIntersections = true;
    const oldButton = document.querySelector('main button');
    const mutations = new MutationObserver(() => {
      const nextButton = document.querySelector('main button');
      if (!nextButton || nextButton === oldButton) return;
      mutations.disconnect();
      resolve([...nextButton.querySelectorAll('img[src]')].filter(img => getComputedStyle(img).visibility === 'visible').map(img => img.src));
    });
    mutations.observe(document.querySelector('main'), {childList:true, subtree:true});
    window.moveSentImages('pending','submitted');
    window.render('/api/media/' + 'a'.repeat(32),false,'fixture','submitted');
  }));
  assert.deepEqual(firstCommit,[blob]);
  await page.waitForFunction(() => window.heldIntersections.length > 0);
  assert.equal(await bubble.locator('img:visible').getAttribute('src'),blob);
  await page.evaluate(() => {
    window.holdIntersections = false;
    for (const deliver of window.heldIntersections.splice(0)) deliver();
  });
  await page.evaluate(() => {
    for (let i=0;i<49;i++) window.rememberSentImage('other',i,URL.createObjectURL(new Blob(['other'])),5);
  });
  assert.ok(await page.evaluate(url => fetch(url).then(r => r.ok,() => false),blob));
  serverThumb.resolve(200);
  await page.waitForFunction(url => document.querySelector('main img')?.getAttribute('src') === url && document.querySelectorAll('main img').length === 1,thumbnail(path));
  await scroll(page,0);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.evaluate(() => { window.holdIntersections = true; });
  const offscreenRequests = requests.length;
  await render(page,other,false,'different-position','submitted');
  await page.waitForFunction(() => window.heldIntersections.length > 0);
  assert.equal(await bubble.locator('img[src]').count(),0);
  assert.equal(requests.length,offscreenRequests);
  await render(page,null);
  await bubble.waitFor({state:'detached'});
  assert.equal(await page.evaluate(url => fetch(url).then(r => r.ok,() => false),blob),false);
});

test('真实媒体路由: Chrome 保存 WebP、下载原件，并记录点击时间与实际响应字节', async t => {
  const root = await mkdtemp(join(tmpdir(),'visible-preview-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const media = createMediaService({uploadRoot:join(root,'uploads')});
  const row = await media.store(photo,{name:'fixture.png'});
  const webp = await media.store(images[2048],{name:'fixture.preview.webp'});
  const route = createMediaRoutes(media);
  let asset = current;
  const server = createServer(async (request,response) => {
    const url = new URL(request.url,'http://localhost');
    if (url.pathname === '/') return response.writeHead(200,{'Content-Type':'text/html'}).end(html);
    if (url.pathname === '/fixture.js') return response.writeHead(200,{'Content-Type':'text/javascript'}).end(asset.js);
    if (url.pathname === '/fixture.css') return response.writeHead(200,{'Content-Type':'text/css'}).end(asset.css);
    if (!url.pathname.startsWith('/api/media/')) return response.writeHead(204).end();
    if (url.searchParams.get('preview') === 'display' && !url.searchParams.has('save')) await delay(120);
    return route(request,response,url);
  });
  await new Promise(done => server.listen(0,'127.0.0.1',done));
  t.after(() => server.close());
  const address = 'http://127.0.0.1:'+server.address().port;
  assert.deepEqual(await readdir(root),['uploads']);
  const sumBytes = page => page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => entry.initiatorType === 'img' && new URL(entry.name).pathname.startsWith('/api/media/'))
    .reduce((sum, entry) => sum + entry.encodedBodySize, 0));
  // Prime the same server cache for both frontends; each Chrome context starts cold.
  for (const preset of ['1','display']) await (await fetch(address+row.url+'&preview='+preset)).arrayBuffer();
  const stats = [];
  for (const width of [1280,390]) for (const [label,assets] of [['before',before],['after',current]]) {
    if (!assets) continue;
    asset = assets;
    const page = await browser.newPage({viewport:{width,height:760}});
    t.after(() => page.close());
    await page.goto(address);
    await render(page,row.url);
    await button(page).waitFor();
    await page.evaluate(() => { window.entered = performance.now(); });
    await scroll(page,1450);
    const thumbMs = await page.locator('main img').evaluate(async image => { await image.decode(); return performance.now()-window.entered; });
    const src = row.url + '&preview=display';
    if (label === 'after') await decoded(page,src);
    const preClickBytes = await sumBytes(page);
    await button(page).evaluate(node => node.addEventListener('click',() => { window.clicked = performance.now(); },{once:true}));
    await button(page).click();
    const clickMs = await dialog(page).locator('img').evaluate(async image => { await image.decode(); return performance.now()-window.clicked; });
    const bytes = await sumBytes(page);
    stats.push({width,label,thumbMs:Math.round(thumbMs),clickMs:Math.round(clickMs),preClickBytes,clickBytes:bytes-preClickBytes,bytes});
    assert.ok(preClickBytes > 0 && bytes > 0);
    if (label === 'after') {
      assert.equal(bytes,preClickBytes);
      await dialog(page).locator('img').evaluate(node => { window.firstLarge = node; });
      await scroll(page,0);
      // Keep the displayed node even after its thumbnail leaves the viewport.
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.equal(await dialog(page).locator('img').evaluate(node => node === window.firstLarge),true);
      await close(page);
      await page.waitForFunction(() => !window.firstLarge.hasAttribute('src'));
      await scroll(page,1450);
      await page.waitForFunction(url => window.decoded.filter(item => item.src === url && item.width === 2048).length >= 3,src);
      await button(page).click();
      assert.equal(await dialog(page).locator('img').evaluate(node => node === window.firstLarge),false);
      const transferred = await page.evaluate(url => performance.getEntriesByType('resource')
        .filter(entry => new URL(entry.name).pathname + new URL(entry.name).search === url && entry.transferSize > 0).length,src);
      assert.equal(transferred,1);
      t.diagnostic(`${width}px: 离屏释放节点，返回额外响应体 0 B`);
      const getFile = async name => {
        const [download] = await Promise.all([page.waitForEvent('download'),dialog(page).getByRole('link',{name}).click()]);
        return readFile(await download.path());
      };
      const saved = await sharp(await getFile('保存图片')).metadata();
      assert.equal(saved.format,'webp');
      assert.equal(saved.width,2048);
      assert.deepEqual(await getFile('下载原图'),photo);
      assert.ok(webp.url.includes('webpOnly=1'));
      {
        await close(page);
        await dialog(page).waitFor({state:'hidden'});
        await render(page,webp.url);
        await button(page).click();
        await dialog(page).getByRole('link',{name:'保存图片'}).waitFor();
        assert.equal(await dialog(page).getByRole('link',{name:'下载原图'}).count(),0);
      }
    }
    await page.close();
  }
  t.diagnostic(JSON.stringify(stats));
});
