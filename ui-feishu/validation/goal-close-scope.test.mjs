import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {realpathSync} from 'node:fs';
const require=createRequire(realpathSync(new URL('../node_modules/vite/package.json',import.meta.url)));
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
test('cold-open blocked employee goal: close sends correct binding before any goal event or edit',async t=>{
 const js=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,loader:'tsx',contents:`
 import React from 'react';import{createRoot}from'react-dom/client';import{useThreadGoal}from'./shared/features/goals/hooks/useThreadGoal';import{GoalControl}from'./shared/features/goals/components/GoalControl';
 let goal={threadId:'emp',status:'blocked',objective:'工作目标',updatedAt:100,timeUsedSeconds:0,tokensUsed:0};
 const store={get:()=>({goal}),request:async()=>true,update:(_,v)=>{goal=v.goal},committed:new Map(),synced:new Set(),dismissedGoals:new Map()};
 function Panel(){const s=useThreadGoal('emp',store);window.emitGoal=next=>s.handleEvent({type:'goal_status',threadId:'emp',goal:next});return s.goal?<GoalControl {...s} onClear={()=>s.clear()}/>:<span>普通对话</span>}
 createRoot(document.body.appendChild(document.createElement('main'))).render(<Panel/>);`},bundle:true,jsx:'automatic',write:false,loader:{'.module.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});t.after(()=>browser.close());
 const page=await browser.newPage();let received;
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/api/session/goal'){received=r.request().postDataJSON();return r.fulfill({status:received.conversationId==='agent-1'?200:409,contentType:'application/json',body:'{"goal":null}'});}
 return r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});});
 await page.goto('http://localhost/?thread=emp&conversation=agent-1');await page.addScriptTag({content:js.outputFiles[0].text});
 await page.getByRole('button',{name:'清除目标'}).click();await page.getByText('普通对话').waitFor({timeout:3000});
 assert.deepEqual(received,{threadId:'emp',conversationId:'agent-1',preserveCompletion:false});
 await page.setViewportSize({width:390,height:844});
 const active={threadId:'emp',objective:'自动续跑',status:'active',createdAt:100,updatedAt:101,timeUsedSeconds:1};
 await page.evaluate(value=>window.emitGoal(value),active);
 await page.getByText('进行中的目标').waitFor({timeout:2000});
 await page.evaluate(value=>window.emitGoal({...value,status:'complete',timeUsedSeconds:153}),active);
 await page.getByText('已达成目标').waitFor({timeout:2000});
 await page.evaluate(()=>window.emitGoal(null));
 await page.getByText('2 分 33 秒').waitFor({timeout:2000});
 await page.getByRole('button',{name:'关闭目标提示'}).click({timeout:2000});
 await page.getByText('普通对话').waitFor({timeout:2000});
 assert.deepEqual(received,{threadId:'emp',conversationId:'agent-1',preserveCompletion:false,
   completion:{createdAt:active.createdAt,updatedAt:active.updatedAt}});
});

test('restart interrupts an automatic goal turn without disabling a later resume',async t=>{
 const js=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,loader:'tsx',contents:`
 import React from 'react';import{createRoot}from'react-dom/client';
 import {ConversationComposer} from './shared/features/conversations/components/ConversationComposer';
 const root=createRoot(document.body.appendChild(document.createElement('main')));
 const goal={threadId:'emp',objective:'自动续跑',status:'active',updatedAt:100,timeUsedSeconds:90,tokensUsed:0};
 const restart={threadId:'emp',active:false,phase:'interrupted',interruptionReason:'serviceRestart',updatedAt:new Date(105000).toISOString()};
 window.show=(status={},patch={})=>root.render(<ConversationComposer connected selected shownModel="" shownEffort="" modelError="" models={[]} contextStatus={{}} status={{...restart,...status}} goal={{...goal,...patch}}
 onChangeGoalStatus={async next=>{window.action=next;window.show({},{updatedAt:106,status:next});return true}}/>);
 window.show();`},bundle:true,jsx:'automatic',write:false,loader:{'.module.css':'empty','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>t.diagnostic(e.message));
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
 await page.goto('http://localhost/?thread=emp');await page.addScriptTag({content:js.outputFiles[0].text});
 const stop=page.getByRole('button',{name:'停止当前任务'});
 await page.getByText('自动续跑',{exact:true}).waitFor({timeout:2500});
 assert.equal(await stop.count(),0);
 await page.getByText('1 分 35 秒').waitFor({timeout:2000});
 await page.evaluate(()=>window.show({},{status:'paused',updatedAt:250,timeUsedSeconds:150}));
 await page.getByText('已暂停的目标').waitFor({timeout:2000});
 await page.getByText('2 分 30 秒').waitFor({timeout:2000});assert.equal(await stop.count(),0);
 await page.getByRole('button',{name:'恢复目标'}).click({timeout:2000});
 await stop.waitFor({timeout:2000});assert.equal(await page.evaluate(()=>window.action),'active');
 await page.evaluate(()=>window.show({phase:'completed',interruptionReason:undefined}));
 await page.getByText('进行中的目标').waitFor({timeout:2000});assert.equal(await stop.count(),1);
 await page.evaluate(()=>window.show({},{status:'complete'}));
 await page.getByText('已达成目标').waitFor({timeout:2000});assert.equal(await stop.count(),0);
});
