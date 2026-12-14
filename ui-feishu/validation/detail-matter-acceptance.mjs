import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const out=process.env.MATTER_OUTPUT || fileURLToPath(new URL('../../output/morandi-review/acceptance/',import.meta.url));
const title='话题展开后保留图标、长标题和摘要的原来位置';
const req='docs/project-management/items/FEAT-001/对话详情.md#detail-expanded';
export function matterRecords(now){
  const at=(day,h,m)=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+day,h,m).toISOString();
  return [{id:'main',turnId:'t',turnIds:['t'],title,stage:'验证中',at:at(0,10,45),summary:'展开后摘要留在同一位置，标题和阶段标签同行。点开文件名可查看完整路径，再收起时，时间和图标仍在原列。',requirement:req,
    actions:[{kind:'change',text:'固定标题与摘要起点',ref:'ui-feishu/src/features/status-panel/panel.css',at:at(0,10,20)},
    {kind:'change',text:'补记开合验收定义',ref:req,at:at(0,10,12)},
    {kind:'commit',text:'保存布局调整',ref:'8ae05c1',at:at(0,10,34)},
    {kind:'change',text:'保留话题图标',ref:'ui-feishu/src/features/status-panel/StatusPanel.tsx',at:at(0,10,27)}],
    history:[{title:'窄屏标题和时间对齐',stage:'验证中',at:at(-1,17,35),requirement:req,summary:'标题已对齐，等待视觉验收。'}]},
    ...['独审通过待上线','独审通过，待上线'].map((stage,i)=>({
      id:'waiting-'+i, title:'发布事项'+i, stage, at:at(0,9,i), summary:'独审通过，等待发布。'
    })),
    {id:'cache',title:'返回时保留详情',stage:'开发中',at:at(-1,15,20),summary:'本地缓存已接入，待验证再次打开时的显示。',requirement:req.split('#')[0]}];
}
export function matterSection(q,now){
  const section=q.get('section');
  const rows=section==='activity'?[{id:'t',steps:['核对需求','检查窄屏布局'].map((label,i)=>({id:String(i),at:new Date(+now+i*60000).toISOString(),tags:[{kind:'review',label}]}))}]:
    section==='outputs'&&q.get('turnId')==='t'?[{id:'artifact',role:'assistant',blocks:[{id:'report',type:'file',source:'/fixture/report.txt',name:'验收记录.txt'}]}]:[];
  return {version:'fixture',order:rows.map(r=>r.id),rows,meta:{}};
}
export async function checkMatter(page,panel,label){
  await mkdir(out,{recursive:true});
  const row=panel.locator('.matter').filter({has:page.getByText(title,{exact:true})}).first(),head=row.locator(':scope > summary');
  const measurements={};
  const capture=async(name,anchor=head)=>{
    await anchor.scrollIntoViewIfNeeded();
    const icons=await anchor.locator('i[data-morandi]').evaluateAll(nodes=>nodes.map(el=>{
      const a=el.getBoundingClientRect(),svg=el.querySelector('svg'),b=svg.getBoundingClientRect();
      return {width:a.width,height:a.height,glyph:[b.width,b.height],offset:[b.x+b.width/2-a.x-a.width/2,b.y+b.height/2-a.y-a.height/2],
        ink:getComputedStyle(svg).color,background:getComputedStyle(el).backgroundColor};
    }));
    assert.ok(icons.length);
    for(const icon of icons){assert.equal(icon.width,icon.height);assert.deepEqual(icon.offset,[0,0]);assert.equal(icon.ink,'rgb(255, 255, 255)');}
    measurements[name]=icons;await panel.screenshot({path:out+label+'-'+name+'.png'});};
  await head.waitFor();
  const pending = panel.locator('.sp-topic-title').filter({hasText:'发布事项'}).locator('.sp-tag');
  assert.deepEqual(await pending.allTextContents(), ['待上线','待上线']);
  assert.ok(await pending.evaluateAll(tags => tags.every(tag => tag.clientHeight <= 22 && tag.scrollWidth <= tag.clientWidth)));
  const measure=()=>head.evaluate(e=>Object.fromEntries(['i','strong','.sp-tag','time','small'].map(sel=>{
    const n=e.querySelector(sel),b=n.getBoundingClientRect();return [sel,[b.left,b.right,getComputedStyle(n).color]];
  })));
  await panel.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished))});await head.click({trial:true});const before=await measure();
  const startWatch=el=>{
    const header=el.querySelector(':scope>summary'),icon=header.querySelector('i'),summary=header.querySelector('small');
    let frames=0,blank=false,active=true;
    const sample=()=>{if(!el.isConnected||header.querySelector('i')!==icon||header.querySelector('small')!==summary||!summary.getClientRects().length||
      (el.open&&!el.querySelector(':scope>.matter-body')))blank=true;};
    const watch=()=>{if(active){frames++;sample();requestAnimationFrame(watch)}};watch();
    const obs=new MutationObserver(sample);obs.observe(el,{subtree:true,attributes:true,childList:true});window.finishWatch=()=>{active=false;obs.disconnect();return {frames,blank}};
  };
  await row.evaluate(startWatch);await capture('收起');await head.click();
  await row.getByLabel('本次产物').waitFor();
  assert.deepEqual(await measure(),before);
  assert.equal(await head.locator('small').evaluate(e=>getComputedStyle(e).webkitLineClamp),'none');
  assert.equal(await head.locator('strong').evaluate(e=>e.offsetHeight>parseFloat(getComputedStyle(e).lineHeight)),true);
  assert.ok(before.strong[1]<=before['.sp-tag'][0]&&before['.sp-tag'][1]<=before.time[0]);
  assert.deepEqual(await row.locator('.sp-detail>.sp-tag').allTextContents(),['关联需求','需求更新','代码改动','代码改动','代码提交','本次产物']);
  assert.deepEqual(await row.locator('.sp-detail strong').allTextContents(),['FEAT-001 · 对话详情','补记开合验收定义','保留话题图标','固定标题与摘要起点','保存布局调整','验收记录.txt']);
  assert.deepEqual(await row.locator('.sp-step .sp-badge').allTextContents(),['核对需求','检查窄屏布局']);
  await capture('展开');const path=row.locator('.sp-reference').first();assert.equal(await path.locator('code').isVisible(),false);
  await path.locator('summary').click();assert.equal(await path.locator('code').innerText(),req);await path.locator('summary').click();
  await head.click();assert.deepEqual(await measure(),before);await capture('再收起');
  const frames=await page.evaluate(()=>window.finishWatch());assert.ok(frames.frames>2&&!frames.blank);
  const daily=panel.locator('.sp-work').filter({has:page.getByText('产品推进',{exact:true})}).first();
  await daily.locator(':scope>summary').click();
  const items=daily.locator('.matter-body>.matter');
  assert.deepEqual(await items.locator(':scope>summary strong').allTextContents(),['窄屏标题和时间对齐','返回时保留详情']);
  assert.deepEqual(await items.locator(':scope>summary .sp-tag').allTextContents(),['验证中','开发中']);
  for(const item of await items.all())await item.locator(':scope>summary').click();
  for(const item of await items.all())assert.deepEqual(await item.locator('.sp-detail>.sp-tag').allTextContents(),['关联需求']);
  assert.equal(await panel.locator('.sp-body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await capture('日结',daily);
  await writeFile(out+label+'.json',JSON.stringify({viewport:page.viewportSize(),headerBounds:before,measurements,frames,states:['收起','展开','再收起','日结'],stages:['验证中','开发中']},null,2));
}
