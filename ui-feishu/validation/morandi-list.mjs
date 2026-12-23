import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import { launchBrowser, serveUi } from './browser.mjs';
const out=fileURLToPath(new URL('../../output/morandi-review/acceptance/',import.meta.url));
const server = await serveUi();
try{
  const browser=await launchBrowser();
  try{
    await mkdir(out,{recursive:true});
    for(const width of [320,1280]){
      const page=await browser.newPage({viewport:{width,height:900}});
      await page.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><main class="contacts-scroll" style="max-width:354px"></main><script type=module src="/validation/morandi-list.fixture.tsx"></script>'}));
      await page.goto(server.origin + '/'+'list-fixture');
      await page.locator('.avatar').last().waitFor();
      const rows=await page.locator('.contact-main').evaluateAll(nodes=>nodes.map(n=>{
        const avatar=n.querySelector('.avatar'),box=avatar.getBoundingClientRect(),s=getComputedStyle(avatar),tag=n.querySelector('.contact-top [data-morandi]');
        return {label:n.ariaLabel,width:box.width,height:box.height,radius:s.borderRadius,bg:s.backgroundColor,ink:s.color,tag:tag&&[getComputedStyle(tag).backgroundColor,getComputedStyle(tag).color]};
      }));
      const backgrounds=['112, 99, 137','80, 111, 102','83, 109, 134','83, 109, 134','83, 109, 134','134, 94, 105','83, 109, 134'];
      const tagBackgrounds=['112, 99, 137',null,'83, 109, 134','112, 99, 137','128, 100, 71',null,'83, 109, 134'];
      assert.equal(rows.length,7);
      rows.forEach((r,i)=>{assert.equal(r.width,r.height);assert.equal(r.radius,'50%');assert.equal(r.ink,'rgb(255, 255, 255)');assert.equal(r.bg,'rgb('+backgrounds[i]+')');assert.deepEqual(r.tag,tagBackgrounds[i] ? ['rgb('+tagBackgrounds[i]+')',r.ink] : null);});
      await page.locator('main').screenshot({path:out+'列表-'+width+'.png'});
      await page.getByRole('button',{name:'打开技术研发单聊'}).click();assert.equal(await page.locator('body').getAttribute('data-open'),'dev');
      await writeFile(out+'列表-'+width+'.json',JSON.stringify(rows,null,2));await page.close();
    }
  }finally{await browser.close()}
}finally{await server.close()}
