import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root=fileURLToPath(new URL('../',import.meta.url)), out=process.env.IDENTITY_OUTPUT || join(root,'../output/employee-identity');
const cacheDir=await mkdtemp(join(tmpdir(),'negus-list-'));
const vite=await createServer({root,cacheDir,configFile:false,esbuild:{jsx:'automatic'},
  define:{__APP_BUILD_ID__:'"fixture"'},resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:0}});
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const roster={researcher:'产品分析',developer:'技术研发',reviewer:'风控质量',manager:'运营管理',grok:'Grok 助手','material-notes':'资料总结','negus-assistant':'negus助手'};
const now='2026-12-12T08:00:00Z';
const entry=(id,title,main=false)=>({id,title,main,threadId:id,conversationId:main?id:'task-'+id,lastActivityAt:now});
const projects=Object.entries(roster).map(([id,name])=>({id,kind:'employee',employeeId:id,name,mainThreadId:id,conversations:[entry(id,name,true)]}));
projects[1].conversations.push(entry('cross','派工摘要'),entry('result','执行摘要'),entry('mine','本人追加'));
for (const project of projects) project.conversations.push(entry('reply-'+project.id, project.name+'任务'));
projects.push({id:'normal',name:'普通项目',kind:'personal',conversations:[{...entry('normal','项目对话'),conversationId:'ordinary'}]});
const body=(role,text,extra={})=>({id:'message',role,text,createdAt:now,...extra});
const messages={cross:body('user','请核对附件',{authorId:'researcher',authorName:'助手',displaySourceAgentId:'researcher'}),
  result:body('assistant','',{blocks:[{type:'file',id:'f',name:'记录.pdf',source:'fixture.pdf'}]}),
  mine:body('user','我的追加'),normal:body('assistant','项目答复')};
const summaries=projects.flatMap(p=>p.conversations.map(c=>({threadId:c.id,title:c.title,source:'codex',sourceRevision:'r1',messageCount:1,updatedAt:now,latestUser:'',latestAssistant:''})));
let held=null, release, browser;
try {
  await vite.listen(); await mkdir(out,{recursive:true});
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(12000);
  await page.addInitScript(()=>{window.EventSource=class{constructor(){window.fixtureSource=this;setTimeout(()=>this.onopen?.(),0)}close(){}}});
  await page.route('**/api/**',async route=>{
    const u=new URL(route.request().url()),id=u.searchParams.get('threadId');
    if(!u.pathname.startsWith('/api/'))return route.continue();
    let json={};
    if(u.pathname==='/api/project')json={name:'普通项目',root:'/fixture',mode:'interactive'};
    if(u.pathname==='/api/project-directory')json={projects};
    if(u.pathname==='/api/sessions'){if(held)await held;json=summaries}
    if(u.pathname==='/api/thread-residency')json={threadIds:['result','developer']};
    if(u.pathname==='/api/models')json=[];
    if(u.pathname==='/api/group/rooms')json={rooms:[]};
    if(u.pathname==='/api/model-channels')json={channels:[]};
    if(u.pathname==='/api/session'){
      if(held)await held;
      const reply = id.startsWith('reply-') ? body('assistant', id, {id}) : body('assistant','助手：正文原句');
      json={session:{...summaries.find(s=>s.threadId===id),messages:[messages[id]||reply]},
        sourceRevision:'r1',status:{type:'execution_status',threadId:id,active:false,phase:'idle',activities:[]},
        context:{phase:'idle',threadId:id},goal:null,queue:[],input:null};
    }
    return route.fulfill({json});
  });
  await page.goto(vite.resolvedUrls.local[0]+'?thread=normal');
  const button=name=>page.getByRole('button',{name,exact:true});
  const row=name=>button('打开'+name);
  const preview=async(name,value)=>{await row(name).locator('.contact-preview').getByText(value,{exact:true}).waitFor()};
  const avatar=async name=>row(name).locator('.avatar').evaluate(el=>({icon:el.querySelector('svg')?.getAttribute('class'),bg:getComputedStyle(el).backgroundColor,
    ink:getComputedStyle(el).color,radius:getComputedStyle(el).borderRadius,dot:!!el.querySelector('i'),pulsing:!!el.querySelector('i.pulsing')}));
  await preview('技术研发单聊','助手：正文原句');
  const icons=await Promise.all(Object.values(roster).map(n=>avatar(n+'单聊')));
  assert.equal(new Set(icons.map(a=>a.icon)).size,7);assert.equal(new Set(icons.map(a=>a.bg)).size,7);
  for(const [i,expected] of ['lightbulb','code','shield-check','gauge'].entries())assert(icons[i].icon.includes(expected),icons[i].icon);
  for(const a of icons){assert.equal(a.ink,'rgb(255, 255, 255)');assert.equal(a.radius,'50%')}
  const expected={派工摘要:'产品分析：请核对附件',执行摘要:'技术研发：[文件] 记录.pdf',本人追加:'我：我的追加'};
  for(const [name,value] of Object.entries(expected))await preview(name,value);
  await preview('项目对话','助手：项目答复');assert.equal((await avatar('项目对话')).icon,undefined);
  const image=async label=>page.locator('.message-list').screenshot({path:join(out,label+'.png')});
  await image('全部');await button('员工').click();await button('展开技术研发').click();
  for(const [name,value] of Object.entries(expected))await preview(name,value);
  assert.deepEqual(await avatar('执行摘要'),icons[1]);assert(icons[1].dot);await image('员工');
  await button('后台').click();
  for(const [name,value] of Object.entries(expected))await preview(name,value);
  assert.equal(await row('技术研发单聊').count(),0);assert.deepEqual(await avatar('执行摘要'),icons[1]);await image('后台');
  const event=active=>page.evaluate(active=>window.fixtureSource.onmessage({data:JSON.stringify({type:'execution_status',threadId:'result',turnId:'t',
    phase:active?'running':'idle',active,activities:[],updatedAt:new Date().toISOString()})}),active);
  await event(true);await preview('执行摘要','助手正在运行...');assert((await avatar('执行摘要')).pulsing);
  await event(false);await preview('执行摘要',expected.执行摘要);assert.deepEqual(await avatar('执行摘要'),icons[1]);
  // Start a new document with summary metadata only for two rows. One is the legacy string format.
  await page.evaluate(async()=>{
    const cache=await import('/shared/features/conversations/data/conversationSnapshot.ts');
    await cache.flushConversationSnapshot();const db=await cache.openConversationCache();
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['metadata','threads'],'readwrite'), meta=tx.objectStore('metadata'), req=meta.get('snapshot');
      req.onsuccess=()=>{const s=req.result;const result=s.sessions.find(s=>s.threadId==='result');
        if(result?.cachedPreview?.text!=='[文件] 记录.pdf')return tx.abort();
        s.sessions.find(s=>s.threadId==='cross').cachedPreview='助手：旧版原文';meta.put(s,'snapshot');
        for(const id of ['cross','result'])tx.objectStore('threads').delete(id)};
      tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(new Error('invalid persisted snapshot'));
    });
  });
  held=new Promise(r=>release=r);await page.reload();
  await button('全部').click();await preview('派工摘要','助手：旧版原文');await preview('执行摘要',expected.执行摘要);await image('冷启');
  held=null;release();await preview('派工摘要',expected.派工摘要);await preview('执行摘要',expected.执行摘要);await image('恢复');
  await button('后台').click();
  for (const [index, [id, name]] of Object.entries(roster).entries()) {
    const task = name + '任务';
    const {bg, icon} = await avatar(task);
    assert.equal(bg, icons[index].bg, task);
    assert.equal(icon, icons[index].icon, task);
    await row(task).click();
    const reply = page.locator('[data-message-id="reply-' + id + '"] article');
    const color = await reply.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
    assert.equal(color, bg, task + '正文头像');
  }
  await writeFile(join(out,'result.json'),JSON.stringify({passed:true,roster,icons,filters:['全部','员工','后台'],expected,
    ordinary:'助手：项目答复',cold:{structured:expected.执行摘要,legacy:'助手：旧版原文'},restored:expected.派工摘要,statusAndResidentDot:true},null,2));
  console.log('PASS employee identity, authors, files, residency, activity and cold cache restoration');
} finally {release?.();await browser?.close();await vite.close();await rm(cacheDir,{recursive:true,force:true})}
