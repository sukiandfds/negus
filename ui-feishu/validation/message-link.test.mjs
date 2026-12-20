import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';

import { homedir } from 'node:os';
const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const { chromium } = require(require.resolve('playwright',{paths:[new URL('..',import.meta.url).pathname,
  homedir()+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node']}));

test('message link focuses loaded and isolated messages, preserves position on miss',async t=>{
  const bundle=await require('esbuild').build({stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import {ConversationView} from './shared/features/conversations/components/ConversationView';
    const root=createRoot(document.body);
    const messages=Array.from({length:12},(_,i)=>({id:'m'+i,role:'user',text:'row'+i,createdAt:new Date(1700000000000+i*1000).toISOString()}));
    messages[11].deliveryState='sending';
    window.render=extra=>root.render(<ConversationView session={{threadId:'t',messages:extra?[extra,...messages]:messages}} executionStatus={{active:false,phase:'idle'}} queue={[]} />);
    window.render();`,loader:'tsx',resolveDir:new URL('..',import.meta.url).pathname},
    bundle:true,write:false,jsx:'automatic',loader:{'.module.css':'empty','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({permissions:['clipboard-read','clipboard-write']});
  page.setDefaultTimeout(3000);
  page.on('pageerror',e=>t.diagnostic(e.message));
  const old={id:'old',role:'user',text:'old',createdAt:'2020-01-01T00:00:00Z'};
  const calls=[];
  let deleted=false;
  await page.route('https://test.local/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/session'){
      const id=url.searchParams.get('messageId'); calls.push(id);
      return route.fulfill({json:{threadId:'t',messages:id==='old'?[old]:['m5','m7'].includes(id)&&!deleted?[{...old,id,text:'current-'+id,createdAt:new Date(1700000000000+Number(id.slice(1))*1000).toISOString()}]:[]}});
    }
    return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><style>body>div>div:has(>section){height:300px;overflow:auto}[data-message-id]{height:100px;overflow:hidden}</style><body></body>'});
  });
  await page.goto('https://test.local/?thread=t&message=m5&details=1');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const go=id=>page.evaluate(id=>{history.pushState({},'',`/?thread=t&message=${id}&details=1`);dispatchEvent(new Event('negus:navigate'));},id);
  const pos=()=>page.locator('section[aria-label="真实项目对话"]').evaluate(el=>el.parentElement.scrollTop);
  await page.locator('[data-message-id=m5]').waitFor();
  assert.equal(await pos(),400);
  assert.equal(await page.getByLabel('复制消息链接').count(),11);
  assert.equal(await page.getByLabel('复制内容').count(),12);
  await page.locator('[data-message-id=m5]').getByLabel('复制消息链接').click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://test.local/?thread=t&message=m5&details=1');
  await go('m7'); await page.getByText('current-m7').waitFor(); assert.equal(await pos(),600);
  await go('missing'); await page.getByRole('alert').waitFor(); assert.equal(await pos(),600);
  await go('old'); await page.locator('[data-message-id=old]').waitFor();
  assert.deepEqual(calls,['m5','m7','missing','old']);
  await page.evaluate(old=>window.render({...old,text:'formal'}),old);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByText('formal',{exact:true}).count(),0);
  await page.waitForFunction(()=>document.querySelectorAll('[data-message-id]').length===13);
  assert.equal(await page.locator('[data-message-id=old]').count(),1);
  await go('missing'); await page.getByRole('alert').waitFor();
  deleted=true;
  await go('m5'); await page.waitForFunction(()=>!document.querySelector('[data-message-id=m5]') && document.querySelector('[role=alert]'));
  assert.equal(calls.at(-1),'m5');
  for(const route of ['?thread=other&details=1','?archived=1&details=1']){
    await page.evaluate(route=>{history.pushState({},'',route);dispatchEvent(new Event('popstate'));},route);
    await page.getByRole('alert').waitFor({state:'detached'});
    assert.equal(new URL(page.url()).searchParams.get('details'),'1');
    await go('missing'); await page.getByRole('alert').waitFor();
  }
});
