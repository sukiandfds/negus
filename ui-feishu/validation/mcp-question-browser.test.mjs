import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {modelWorkflow} from '../../windows/tests/model-workflow.fixture.mjs';
import { defaultReply, launchBrowser, serveUi } from './browser.mjs';

for (const mobile of [false,true]) for (const mode of ['answer','sync','chat','timeout']) {
test('【测试】'+(mobile?'手机':'电脑')+mode, {timeout:60000}, async t=>{
  const f=await modelWorkflow(t,undefined,undefined,{ordinaryTitle:'【测试】提问卡验证'});
  const id=f.ordinaryId;
  const base={project:'ordinary',thread:id};
  const submitted=await f.call('message_submit',{...base,submissionId:'ask',text:'请用提问卡问我先检查项目还是模型'});
  const run=f.controls.starts.at(-1);
  const item={type:'agentMessage',id:'call_ask',delivery:'async',phase:'final_answer',text:'先检查项目还是模型\n- 项目\n- 模型',questions:[{title:'先检查项目还是模型',options:['项目','模型']}]};
  const replies=[];
  if(mode==='sync' || (mode==='timeout' && mobile)) {
    f.execution.handleProtocolMessage({method:'item/tool/requestUserInput',id:7,
      [Symbol.for('negus.nativeInput')]:{answer:answers=>replies.push(answers)},
      params:{threadId:id,turnId:submitted.turnId,questions:[{id:'q1',question:'先检查项目还是模型',isOther:true}]}});
  } else f.execution.handleProtocolMessage({method:'item/completed',params:{threadId:id,turnId:submitted.turnId,item}});
  if(mode==='answer') await f.clients.get(run.provider).finish(run.threadId);
  assert.equal((await f.call('question_get',base)).question.requestId,mode==='sync' || (mode==='timeout' && mobile) ? 7 : item.id);
  const vite = await serveUi();
  t.after(()=>vite.close());
  const browser=await launchBrowser();t.after(()=>browser.close());
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1360,height:900},hasTouch:mobile});
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>{window.EventSource=class {readyState=1;constructor(){setTimeout(()=>this.onopen?.(),0);}close(){} };});
  const title='【测试】提问卡验证';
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
  const card=page.getByRole('region',{name:'补充回答'});
  await card.waitFor().catch(async e=>{console.log((await page.locator('body').innerText()).slice(0,520));throw e});
  assert.match(await card.innerText(),/先检查项目还是模型/);
  const button=card.locator('button[type=submit]');
  assert.equal(await button.isDisabled(),true);
  assert.equal(await page.locator('[aria-modal=true]:visible').count(),0);
  const chat=page.locator('.chat-composer textarea:visible, .chat-composer [contenteditable=true]:visible').first();
  await chat.fill('聊天草稿');
  const rect=await card.boundingBox();
  assert.ok(rect.y>=0 && rect.y+rect.height<=(await chat.boundingBox()).y+1);
  await card.getByText('收起',{exact:true}).click();
  await card.getByText('展开',{exact:true}).click();
  if(mode==='chat'){
    const sent=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/session/message' && r.request().method()==='POST');
    await chat.press('Enter');
    assert.ok((await sent).ok());
    assert.equal(f.controls.steers.length,1);
    assert.match(JSON.stringify(f.controls.steers[0].input),/聊天草稿/);
    return;
  }
  if(mode==='timeout'){
    await card.waitFor({state:'hidden',timeout:36000});
    assert.equal((await f.call('question_get',base)).question,null);
    assert.equal(f.controls.starts.length,1);
    assert.deepEqual(replies,mobile?[{}]:[]);
    assert.equal(f.controls.steers.length,0);
    assert.equal(f.execution.getStatus(id).phase,'working');
    console.log({id,mobile,mode,rect,replies,phase:f.execution.getStatus(id).phase});
    return;
  }
  if(mobile || mode==='sync'){
    await card.getByPlaceholder('请输入您的回答').fill('自填验证');
    await page.reload();
    await card.waitFor();
    assert.equal(await card.getByPlaceholder('请输入您的回答').inputValue(),'自填验证');
  } else await card.locator('label').filter({hasText:'项目'}).first().click();
  const output=process.env.NEGUS_QUESTION_CAPTURE;
  if(output)await page.screenshot({path:path.join(output,(mobile?'手机':'桌面')+mode+'.png')});
  const response=page.waitForResponse(r=>r.url().includes('/api/session/user-input')&&r.request().method()==='POST'&&!r.request().postDataJSON().editing);
  await button.click();
  assert.equal((await response).status(),200);
  await card.waitFor({state:'hidden'});
  assert.equal((await f.call('question_get',base)).question,null);
  if(mode==='sync'){
    assert.equal(f.controls.starts.length,1);
    assert.deepEqual(replies,[{q1:{answers:['自填验证']}}]);
    return;
  }
  assert.equal(f.controls.starts.length,2);
  assert.match(JSON.stringify(f.controls.starts.at(-1)),mobile?/自填验证/:/项目/);
  console.log({id,mobile,mode,rect,starts:f.controls.starts.length});
});
}
