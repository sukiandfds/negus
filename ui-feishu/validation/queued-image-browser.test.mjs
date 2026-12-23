import assert from 'node:assert/strict';
import { launchBrowser, serveUi } from './browser.mjs';

const server = await serveUi();
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const uploads = [];
  await page.route('**/api/media/already-uploaded*', r => r.fulfill({ contentType: 'image/png', body: png }));
  await page.route('**/api/uploads?*', async route => {
    const request = route.request(), body = request.postDataBuffer();
    const name = new URL(request.url()).searchParams.get('name'), mimeType = request.headers()['content-type'];
    uploads.push({ name, mimeType, signature: body.toString('ascii', 8, 12), size: body.length });
    await route.fulfill({ json: { id: 'new-upload', name, mimeType, url: '/api/media/new-upload?webpOnly=1' } });
  });
  await page.route('**/fixture.html', r => r.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/validation/queued-image.fixture.tsx"></script>' }));
  await page.goto(server.origin + '/' + 'fixture.html');
  await page.getByRole('region', { name: '指令等候中' }).getByRole('button', { name: '重新编辑' }).click();
  const check = page.getByRole('checkbox', { name: '原图' });
  const add = name => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: png });
  const counts = [];
  const count = async n => { await page.getByText('已选 ' + n + ' 张图片', { exact: true }).waitFor(); counts.push(n); };
  await count(1);
  assert.equal(await check.count(), 0);
  await add('first.png');
  await count(2);
  await check.check();
  await add('second.png');
  await page.getByRole('button', { name: '移除 first.png' }).click();
  await count(2);
  assert(await check.isChecked());
  await page.getByRole('button', { name: '移除 second.png' }).click();
  await count(1);
  assert.equal(await check.count(), 0);
  await add('final.png');
  await count(2);
  assert(!await check.isChecked());
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('output').textContent !== '');
  const files = JSON.parse(await page.locator('output').innerText());
  assert.deepEqual(files.map(f => [f.id, f.url]), [['already-uploaded','/api/media/already-uploaded?webpOnly=1'], ['new-upload','/api/media/new-upload?webpOnly=1']]);
  assert.equal(uploads.length, 1);
  assert.deepEqual([uploads[0].name, uploads[0].mimeType, uploads[0].signature], ['final.preview.webp','image/webp','WEBP']);
  console.log(JSON.stringify({ counts, retainedSelection: true, reselectedChecked: false, uploads, files }));
} finally { await browser.close(); await server.close(); }
