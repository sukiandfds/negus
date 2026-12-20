import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import {modelWorkflow} from '../../windows/tests/model-workflow.fixture.mjs';

import {matterRecords,matterSection,checkMatter} from './detail-matter-acceptance.mjs';
for(const [matter,name] of [[true,'正式详情入口：今天开合与多阶段日结'],[false,'通过普通与员工主对话的真实详情按钮展开周结、月结及来源']])
test(name, {timeout:60000}, async t=>{
  const f=await modelWorkflow(t);
  // With an explicit origin, exercise the published frontend and load the matching backend code for isolated records.
  const release=process.env.PERIOD_APP_RELEASE;
  const routeModule=release?pathToFileURL(path.join(release,'windows/server/status-panel/route.mjs')).href:'../../windows/server/status-panel/route.mjs';
  const {statusPanelRoute}=await import(routeModule);
  let origin=process.env.PERIOD_APP_ORIGIN;
  if(!origin){
    const vite=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,
      esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:JSON.stringify('fixture-topic-periods')},
      resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:0}});
    t.after(()=>vite.close());
    await vite.listen();
    origin=vite.resolvedUrls.local[0];
  }
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  t.after(()=>browser.close());
  const worker=f.workers[0],employee=f.registry.require(worker.id),now=new Date();
  const date=(months,day)=>new Date(now.getFullYear(),now.getMonth()-months,day,12).toISOString();
  const firstTuesday=1+((2-new Date(now.getFullYear(),now.getMonth()-1,1).getDay()+7)%7);
  for(const isEmployee of [false,true]){
    const id=isEmployee?employee.mainThreadId:f.ordinaryId;
    const label=isEmployee?'员工':'普通',title=label+'隔离窗口';
    const conversationId=isEmployee?employee.conversationId:'';
    const source=(at,summary,fields={})=>({title:'验收事项',at,summary,requirement:'FEAT-001#periods',...fields});
    const file=path.join(f.root,'runtime','conversation-topics',createHash('sha256').update(id).digest('hex'),'topics.json');
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,JSON.stringify(matter?matterRecords(now):[{id:'period-source',...source(now.toISOString(),'今天原始明细',{
      stage:'视觉预览待确认',requirement:'docs/items/FEAT-001/对话详情.md#detail-style-v1',
      actions:[
        {kind:'change',text:'更新共用详情导航、运行状态、展开样式与边界测试',ref:'src/panel/StatusPanel.tsx、src/panel/panel.css',at:now.toISOString()},
        {kind:'change',text:'恢复缓存',ref:'src/panel/panelCache.ts',at:now.toISOString()},
      ],
    }),history:[
      source(date(2,9),'月结原始记录。完成基线核对',{highlights:{results:['基线已核对'],pending:['待小范围验证']}}),
      source(date(1,firstTuesday),'周结原始记录甲',{highlights:{decisions:['采用小范围验证'],pending:['待验收']}}),
      source(date(1,firstTuesday+1),'周结原始记录乙',{turnId:'weekly-turn',highlights:{results:['小范围验收通过'],pending:[]},
        actions:[{kind:'commit',text:'补齐回归检查',ref:'synthetic-commit',at:date(1,firstTuesday+1)}]}),
    ]}]));
    const scope=[];
    const loadTopics=statusPanelRoute({projectRoot:f.root,authorizeAgentThread:async args=>{scope.push(args);}});
    const page=await browser.newPage({viewport:{width:isEmployee?(matter?320:412):1280,height:900},timezoneId:isEmployee?'America/Los_Angeles':'Asia/Shanghai'});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const diagnostics=[];
    page.on('console',event=>{if(event.type()==='error')diagnostics.push(event.text());});
    page.on('response',response=>{if(response.status()>=400)diagnostics.push(response.status()+' '+new URL(response.url()).pathname);});
    try{
      await page.addInitScript(()=>{window.EventSource=class { readyState=1; constructor(){setTimeout(()=>this.onopen?.(),0);} close(){} };});
      await page.route('**/api/**',async route=>{
        const request=route.request(),url=new URL(request.url());
        if(!url.pathname.startsWith('/api/'))return route.continue();
        const reply=(json,status=200)=>route.fulfill({json,status});
        if(url.pathname==='/api/session/status-panel'){
          if(url.searchParams.get('section')==='topics'){
            let response;
            await loadTopics({method:'GET'},{writeHead(){},end(body){response=JSON.parse(body);}},url);
            return reply(response);
          }
          return reply(matter?matterSection(url.searchParams,now):{version:'fixture',order:[],rows:[],meta:{}});
        }
        if(url.pathname==='/api/project')return reply({name:'隔离项目',root:f.root,mode:'interactive'});
        if(url.pathname==='/api/project-directory')return reply({projects:isEmployee?[{id:worker.projectKey,kind:'employee',employeeId:worker.id,
          name:worker.name,root:f.root,mainThreadId:id,mainConversationId:conversationId,conversations:[{id,threadId:id,main:true,role:'main',conversationId,title}]}]:[]});
        if(url.pathname==='/api/employee/session')return reply({threadId:id,conversationId});
        if(url.pathname==='/api/sessions')return reply([{threadId:id,title,cwd:f.root,source:'codex',model:'fixture-a',messageCount:4,updatedAt:now.toISOString()}]);
        if(/^\/api\/(session(?:\/|$)|model-(?:channels|defaults))/.test(url.pathname)){
          const response=await route.fetch({url:f.origin+url.pathname+url.search});
          return route.fulfill({response});
        }
        if(url.pathname==='/api/group/rooms')return reply({rooms:[]});
        return reply({});
      });
      await page.goto(new URL('/?'+new URLSearchParams({thread:id,...(isEmployee&&{agent:worker.id,conversationId})}),origin).href);
      await page.getByRole('button',{name:'对话详情',exact:true}).waitFor().catch(async error=>{
        throw Error(JSON.stringify({errors,diagnostics,body:(await page.locator('body').innerText()).slice(0,1200)}),{cause:error});
      });
      await page.getByRole('button',{name:'对话详情',exact:true}).click();
      const panel=page.getByRole('complementary',{name:'对话详情'});
      if(matter){
        await checkMatter(page,panel,label);
        assert.ok(scope.some(args=>args.threadId===id&&args.conversationId===conversationId));
        assert.deepEqual(errors,[]);continue;
      }
      await panel.getByText('今天原始明细',{exact:true}).waitFor();
      const today=panel.locator('.sp-work').filter({hasText:'今天原始明细'}).first();
      await today.locator('summary.sp-entry').click();
      const actions=today.locator('.sp-detail').filter({hasText:'代码改动'});
      await actions.nth(1).waitFor();
      const bounds=await actions.evaluateAll(rows=>rows.map(row=>{
        const box=selector=>row.querySelector(selector).getBoundingClientRect();
        return [box('strong').left,box('time').right,box('strong').right<=box('time').left,
          Math.abs(box('.sp-tag').top-box('strong').top)<2,row.scrollWidth<=row.clientWidth];
      }));
      assert.deepEqual(bounds[0],bounds[1]);
      assert.deepEqual(bounds[0].slice(2),[true,true,true]);
      const ref=actions.first().locator('code');
      assert.equal(await ref.isVisible(),false);
      await actions.first().getByText('StatusPanel.tsx 等 2 个文件').click();
      assert.equal(await ref.innerText(),'src/panel/StatusPanel.tsx、src/panel/panel.css');
      await today.getByText('对话详情.md',{exact:true}).click();
      await today.getByText('docs/items/FEAT-001/对话详情.md#detail-style-v1',{exact:true}).waitFor();
      await actions.first().locator('summary').click();
      assert.equal(await ref.isVisible(),false);
      await today.locator('summary.sp-entry').click();
      const week=panel.locator('details.sp-section').filter({has:page.locator('summary').filter({hasText:/^周结 · /})});
      const month=panel.locator('details.sp-section').filter({has:page.locator('summary').filter({hasText:/^月结 · /})});
      await week.evaluate(section=>{
        window.emptyExpansion=false;
        new MutationObserver(()=>{
          if(section.querySelector('.sp-work[open]:not(:has(.sp-expanded))'))window.emptyExpansion=true;
        }).observe(section,{attributes:true,attributeFilter:['open'],subtree:true});
      });
      await week.getByText('产品推进',{exact:true}).click();
      await week.getByText('小范围验收通过',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.emptyExpansion),false);
      assert.equal(await week.getByRole('heading',{name:'验收事项'}).count(),1);
      assert.equal(await week.getByText('待验收',{exact:true}).count(),0);
      assert.equal(await week.getByText(/周结原始记录乙/).isVisible(),false);
      await week.getByText('查看来源（2 条）',{exact:true}).click();
      await week.getByText(/周结原始记录乙/).waitFor();
      await week.getByText('weekly-turn',{exact:true}).waitFor();
      await week.getByText('synthetic-commit',{exact:true}).waitFor();
      await month.getByText('产品推进',{exact:true}).click();
      await month.getByText('待小范围验证',{exact:true}).waitFor();
      assert.equal(await month.getByText('小范围验收通过',{exact:true}).count(),0);
      await month.getByText('查看来源（1 条）',{exact:true}).click();
      await month.getByText(/月结原始记录/).waitFor();
      const body=panel.locator('.sp-body');
      await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      const header=await page.locator('.chat-header:visible').first().boundingBox();
      const nav=await panel.locator('nav').boundingBox();
      const content=await body.boundingBox();
      assert.ok(nav.y>=header.y+header.height-1 && content.y>=nav.y+nav.height-1);
      await panel.getByRole('button',{name:'日程',exact:true}).click();
      await panel.getByText('当前对话的日程',{exact:true}).waitFor();
      await panel.getByRole('button',{name:'活动',exact:true}).click();
      assert.equal(await body.evaluate(el=>el.scrollTop),0);
      await panel.getByRole('button',{name:'关闭对话详情'}).click();
      await panel.waitFor({state:'hidden'});
      await page.addInitScript(()=>{
        const get=IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get=function(key){
          const request=get.call(this,key);
          if(this.name==='metadata' && String(key).includes('panel-v3')){
            request.addEventListener('success',()=>{window.cachedTopics=!!request.result;});
          }
          return request;
        };
      });
      await page.reload();
      const reopen=page.getByRole('button',{name:'对话详情',exact:true});
      await reopen.waitFor();
      await page.waitForFunction(()=>window.cachedTopics);
      await reopen.evaluate(button=>{
        window.firstPanel=new Promise(resolve=>{
          const observer=new MutationObserver(()=>{
            const panel=document.querySelector('.status-panel');
            if(!panel)return;
            observer.disconnect();
            resolve(panel.textContent.includes('今天原始明细'));
          });
          observer.observe(document.body,{childList:true,subtree:true});
          button.click();
        });
      });
      assert.equal(await page.evaluate(()=>window.firstPanel),true);
      assert.ok(scope.some(args=>args.threadId===id&&args.conversationId===conversationId));
      assert.deepEqual(errors,[]);
      console.log(label+'：详情、周结合并、月结待办、来源时间／轮次／提交均通过');
      assert.match(await readFile(file,'utf8'),/周结原始记录乙/u);
    }finally{await page.close();}
  }
});
