import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {modelWorkflow} from '../../windows/tests/model-workflow.fixture.mjs';
import { defaultReply, launchBrowser, serveUi } from './browser.mjs';

test('真实对话页打开异步提问，选择并提交后原对话继续', {timeout:45000}, async t=>{
  const f=await modelWorkflow(t);
  const id=f.ordinaryId;
  const base={project:'ordinary',thread:id};
  const submitted=await f.call('message_submit',{...base,submissionId:'ask',text:'请用提问卡问我先检查项目还是模型'});
  const run=f.controls.starts.at(-1);
  const item={type:'agentMessage',id:'call_ask',delivery:'async',phase:'final_answer',text:'先检查项目还是模型\n- 项目\n- 模型',questions:[{title:'先检查项目还是模型',options:['项目','模型']}]};
  f.execution.handleProtocolMessage({method:'item/completed',params:{threadId:id,turnId:submitted.turnId,item}});
  await f.clients.get(run.provider).finish(run.threadId);
  assert.equal((await f.call('question_get',base)).question.requestId,item.id);
  const vite = await serveUi();
  t.after(()=>vite.close());
  const browser=await launchBrowser();t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>{window.EventSource=class {readyState=1;constructor(){setTimeout(()=>this.onopen?.(),0);}close(){} };});
  const title='提问卡验证';
  await page.route('**/api/**',async route=>{
    const u=new URL(route.request().url()), reply=json=>route.fulfill({json});
    if(!u.pathname.startsWith('/api/'))return route.continue();
    if(u.pathname==='/api/project')return reply({name:'隔离项目',root:f.root,mode:'interactive'});
    if(u.pathname==='/api/project-directory')return reply({projects:[{id:'ordinary',projectId:'ordinary',kind:'personal',name:'隔离项目',root:f.root,conversations:[{id,threadId:id,role:'standard',title}]}]});
    if(u.pathname==='/api/dot/briefing')return reply({unreadCount:0,updates:[]});
    if(u.pathname==='/api/group/rooms')return reply({rooms:[]});
    if(u.pathname==='/api/sessions')return reply([{threadId:id,title,cwd:f.root,source:'codex',model:'',messageCount:0,updatedAt:'2026-11-29T00:00:00.000Z'}]);
    if(/^\/api\/(?:models$|session(?:\/|$)|model-(?:channels|defaults))/.test(u.pathname))
      return route.fulfill({response:await route.fetch({url:f.origin+u.pathname+u.search})});
    return reply(defaultReply(u));
  });

  page.on('pageerror',e=>console.log('pageerror',e.message));
  await page.goto(vite.origin+'/?thread='+id);
  const card=page.getByRole('dialog',{name:'Codex 需要您的选择'});
  await card.waitFor().catch(async e=>{console.log((await page.locator('body').innerText()).slice(0,520));throw e});
  assert.match(await card.innerText(),/先检查项目还是模型/);
  const button=card.locator('button[type=submit]');
  assert.equal(await button.isDisabled(),true);
  await card.locator('label').filter({hasText:'项目'}).first().click();
  const output=process.env.NEGUS_QUESTION_CAPTURE;
  if(output)await page.screenshot({path:path.join(output,'提问卡.png')});
  const response=page.waitForResponse(r=>r.url().includes('/api/session/user-input')&&r.request().method()==='POST');
  await button.click();
  assert.equal((await response).status(),200);
  await card.waitFor({state:'hidden'});
  assert.equal((await f.call('question_get',base)).question,null);
  assert.equal(f.controls.starts.length,2);
  assert.match(JSON.stringify(f.controls.starts.at(-1)),/项目/);
  if(output)await page.screenshot({path:path.join(output,'回答后.png')});
});
