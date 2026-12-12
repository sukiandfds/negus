import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {projectTopics} from '../../../windows/server/status-panel/topic-projection.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||process.env.HOME+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'), sharp=require('sharp');
const out=fileURLToPath(new URL('../../../output/detail-matter-review/',import.meta.url));
const server=await createServer({root:fileURLToPath(new URL('../..',import.meta.url)),configFile:false,esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:'"preview"'},server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
const at=(day,t)=>'2026-12-'+day+'T'+t+':00+08:00';
const req='docs/project-management/items/FEAT-001/对话详情.md#detail-expanded';
const first={id:'detail',title:'话题展开时保留摘要位置',stage:'验证中',at:at(12,'10:45'),summary:'展开同一话题时，标题和摘要保留原来的起点。已核对时间右沿，接下来复查窄屏上的长标题和路径折叠。',requirement:req,turnIds:['detail'],actions:[
{kind:'change',text:'固定标题与摘要起点',ref:'ui-feishu/src/features/status-panel/panel.css',at:at(12,'10:20')},
{kind:'change',text:'补记开合验收定义',ref:req,at:at(12,'10:12')},
{kind:'commit',text:'保存布局调整',ref:'8ae05c1',at:at(12,'10:34')},
{kind:'change',text:'保留话题图标',ref:'ui-feishu/src/features/status-panel/StatusPanel.tsx',at:at(12,'10:27')}]};
const second={id:'cache',title:'返回时保留详情',stage:'开发中',at:at(11,'15:20'),summary:'已接入本地缓存，待验证再次打开时的显示。',requirement:req.split('#')[0],turnIds:[]};
const prior={...first,id:'prior',stage:'验证中',at:at(11,'17:35'),summary:'窄屏下的标题和时间已对齐，等待样式确认。',turnIds:[],actions:first.actions.slice(0,1).map(a=>({...a,at:at(11,'17:10')}))};
const projected=projectTopics([first,second,prior],at(12,'12:00'));
const daily=projected.find(r=>r.kind==='daily');
assert.deepEqual(daily.matters.map(i=>[i.id,i.stage]),[['prior','验证中'],['cache','开发中']]);
const steps=['核对需求','检查窄屏布局'].map((label,i)=>({id:String(i),at:at(12,i?'10:40':'10:08'),tags:[{kind:'review',label}]}));
const report={panelWidth:320,timezone:'Asia/Shanghai',states:{},daily:daily.matters.map(i=>[i.title,i.stage])};
for(const scene of ['today','daily']){
 const shots={};
 for(const variant of ['current','proposal']){
 const page=await browser.newPage({timezoneId:'Asia/Shanghai',viewport:{width:320,height:1100},deviceScaleFactor:2});
 const data=scene==='today'?first:daily;
 await page.addInitScript(()=>{window.EventSource=class{close(){}}});
 await page.route('**/api/**',route=>{
 if(!new URL(route.request().url()).pathname.startsWith("/api/"))return route.continue();
 const q=new URL(route.request().url()).searchParams;
 const rows=q.get('section')==='topics'?[data]:q.get('section')==='activity'?[{id:'detail',steps}]:q.get('section')==='outputs'&&q.get('turnId')==='detail'?[{id:'output',role:'assistant',blocks:[{id:'note',type:'markdown',text:'窄屏核对记录：图标、摘要与时间已对齐。'}]}]:[];
 return route.fulfill({json:{rows,order:rows.map(r=>r.id),version:'preview',meta:{today:'2026-12-12'}}})});
 page.on('pageerror', e=>console.error(e));page.on('console', m=>{if(m.type()==='error')console.error(m.text())});
 await page.goto(server.resolvedUrls.local[0]+'validation/detail-matter-preview/index.html?'+variant);
 const outer=page.locator('.sp-section>.sp-work').first(),trigger=outer.locator(':scope > summary');
 await trigger.waitFor({timeout:10000});
 const pos=()=>trigger.evaluate(e=>Object.fromEntries(['i','strong','.sp-tag','time','small'].map(sel=>{const el=e.querySelector(sel);return [sel,el?[el.getBoundingClientRect().x,el.getBoundingClientRect().right,getComputedStyle(el).color]:null]})));
 const take=async state=>{shots[state]??=[];shots[state].push(await page.locator('.status-panel').screenshot());};
 const initial=await pos();
 if(scene==='today')await take('closed');
 await trigger.click();await outer.locator(':scope > div').waitFor();
 if(scene==='today'){
 await page.getByLabel('本次产物').waitFor();
 if(variant==='proposal'){
 assert.deepEqual(await pos(),initial);assert.equal(await trigger.locator('small').evaluate(e=>getComputedStyle(e).webkitLineClamp),'none');
 assert.deepEqual(await outer.locator('.sp-detail>.sp-tag').allTextContents(),['关联需求','需求更新','代码改动','代码改动','代码提交','本次产物']);
 assert.deepEqual(await outer.locator('.sp-detail time').allTextContents(),['10:12','10:27','10:20','10:34']);
 const path=outer.locator('.sp-reference').first();await path.locator('summary').click();assert.equal(await path.locator('code').innerText(),req);await path.locator('summary').click();
 }
 await take('open');await trigger.click();assert.deepEqual(await pos(),initial);await take('reclosed');
 }else{
 if(variant==='proposal'){
 const matters=outer.locator('.matter');assert.deepEqual(await matters.locator(':scope>summary .sp-tag').allTextContents(),['验证中','开发中']);
 await take('matters');for(const m of await matters.all())await m.locator(':scope>summary').click();
 assert.equal(await matters.nth(1).locator('.sp-detail>.sp-tag').allTextContents().then(a=>a.join()),'关联需求');
 }else await take('matters');
 await take('expanded');
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));await page.close();
 }
 for(const [state,[left,right]] of Object.entries(shots)){
 const gap=12,label=80,w=640,h=Math.max((await sharp(left).metadata()).height,(await sharp(right).metadata()).height);
 const header=Buffer.from('<svg width="1292" height="80"><rect width="100%" height="100%" fill="#111318"/><g fill="#e5e7ee" font-family="PingFang SC,sans-serif" font-size="30"><text x="30" y="50">现版</text><text x="682" y="50">方案</text></g></svg>');
 await sharp({create:{width:2*w+gap,height:h+label,channels:3,background:'#111318'}}).composite([{input:header,left:0,top:0},{input:left,left:0,top:label},{input:right,left:w+gap,top:label}]).png().toFile(out+scene+'-'+state+'.png');report.states[scene+'-'+state]=true;
 }
}
await writeFile(out+'verification.json',JSON.stringify(report,null,2));
} finally{await browser.close();await server.close()}
