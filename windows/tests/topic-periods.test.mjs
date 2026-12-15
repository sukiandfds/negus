import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {projectTopics} from '../server/status-panel/topic-projection.mjs';
import {startDirectTurn} from '../server/conversations/conversation-provider-handoff.mjs';
import {statusPanelRoute} from '../server/status-panel/route.mjs';
import {topicWriter} from '../server/status-panel/topics.mjs';

const at=day=>day+'T12:00:00Z';
const action=(day,ref)=>({kind:'commit',text:ref,ref,at:at(day)});
const seed=(day,summary,extras={})=>({at:at(day),title:'模型选择',summary,...extras});
const period=(rows,id)=>rows.find(row=>row.id===id);

test('calendar periods partition dated sources and merge one matter inside each period',()=>{
  const aug=action('2026-08-30','old-commit'), sep=action('2026-09-02','new-commit'), onlyAction=action('2026-09-03','dated-without-snapshot');
  const rows=projectTopics([seed('2026-10-05','今天原始明细',{id:'model',stage:'已上线',requirement:'FEAT-001#new',actions:[aug,sep,onlyAction],history:[
    seed('2026-08-30','确定初版；待复核',{dailyCategory:'product',stage:'讨论',requirement:'FEAT-001#old',actions:[aug]}),
    seed('2026-08-31','确定初版；月末已修复；待压测',{stage:'已修复',requirement:'FEAT-001#old',actions:[aug]}),
    seed('2026-09-01','确定初版；准备灰度',{highlights:{decisions:['小范围灰度'],results:['灰度候选已构建'],pending:['待上线']}}),
    seed('2026-09-02','灰度已上线',{stage:'已上线',requirement:'FEAT-001#rollout',highlights:{results:['灰度已上线'],pending:[]},actions:[aug,sep]}),
    seed('2026-09-07','完成正式环境验证',{stage:'已验证'}),
    seed('2026-09-27','一周前的周结边界',{dailyCategory:'product'}),
    seed('2026-09-28','七个完整日的日结边界',{dailyCategory:'product'}),
    seed('2026-10-04','昨天的记录',{dailyCategory:'product'}),
  ]}),{...seed('2026-08-31','已有日结的重复文本'),id:'daily:2026-08-31:product',day:'2026-08-31',kind:'daily',category:'product'},
  {id:'unknown',title:'旧数据无日期',summary:'可追溯'}], at('2026-10-05'));
  const monthly=period(rows,'monthly:2026-08:product').items;
  assert.equal(monthly.length,1);
  assert.deepEqual(monthly[0].decisions,['确定初版']);
  assert.deepEqual(monthly[0].results,['月末已修复']);
  assert.deepEqual(monthly[0].pending,['待压测']);
  assert.deepEqual(monthly[0].requirements,['FEAT-001#old']);
  assert.deepEqual(monthly[0].actions.map(a=>a.ref),['old-commit']);
  assert.deepEqual(monthly[0].sources.map(({at})=>at),[at('2026-08-30'),at('2026-08-31')]);
  assert.doesNotMatch(JSON.stringify(monthly),/已上线|FEAT-001#new|已有日结的重复文本/u);
  const firstWeek=period(rows,'weekly:2026-08-31:product');
  assert.equal(firstWeek.period.end,'2026-09-06');
  assert.equal(firstWeek.items.length,1);
  assert.deepEqual(firstWeek.items[0].decisions,['小范围灰度']);
  assert.deepEqual(firstWeek.items[0].results,['灰度候选已构建','灰度已上线']);
  assert.deepEqual(firstWeek.items[0].pending,[]);
  assert.deepEqual(firstWeek.items[0].actions.map(a=>a.ref),['new-commit','dated-without-snapshot']);
  assert.equal(firstWeek.items[0].sources[0].requirement,undefined);
  assert.ok(period(rows,'weekly:2026-09-07:product'));
  assert.ok(period(rows,'weekly:2026-09-21:product'));
  assert.ok(period(rows,'daily:2026-09-28:product'));
  assert.ok(period(rows,'daily:2026-10-04:product'));
  assert.equal(rows.filter(row=>row.id==='model').length,1);
  assert.deepEqual(rows.find(row=>row.id==='model').actions,[]);
  assert.equal(rows.find(row=>row.id==='unknown').day,'');
});

test('host timezone and DST use seven complete civil dates; legacy aggregate-only records stay traceable',()=>{
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {projectTopics,topicCalendar} from './windows/server/status-panel/topic-projection.mjs';
    const now='2026-03-10T00:30:00Z';
    const rows=projectTopics([
      {id:'now',at:'2026-03-10T00:01:00Z',summary:'今天'},
      {id:'legacy',kind:'daily',day:'2026-03-01',summary:'旧版事实'},
      {id:'recent',at:'2026-03-02T12:00:00Z',summary:'第七天'},
      {id:'dst',at:'2026-03-09T06:55:00Z',summary:'夏令时后的昨天'},
    ],now);
    assert.deepEqual(topicCalendar(now),{today:'2026-03-09',validUntil:Date.parse('2026-03-10T07:00:00Z')});
    assert.equal(rows[0].id,'now');
    assert.ok(rows.some(row=>row.id==='daily:2026-03-02:other'));
    assert.ok(rows.some(row=>row.id==='daily:2026-03-08:other'));
    const legacy=rows.find(row=>row.id==='weekly:2026-02-23:other').items[0];
    assert.deepEqual(legacy.results,['旧版事实']);
    assert.equal(legacy.sources[0].id,'legacy');
    assert.deepEqual(projectTopics([],now),[]);
  `],{cwd:new URL('../..',import.meta.url),env:{...process.env,TZ:'America/Los_Angeles'},encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);
});

test('the status endpoint and first handoff use the same projection for ordinary and employee scopes',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'negus-periods-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const now=new Date(), old=new Date(now.getFullYear(),now.getMonth()-1,3,12).toISOString();
  const writer=topicWriter(root);
  const seen=[];
  const route=statusPanelRoute({projectRoot:root,authorizeAgentThread:async scope=>seen.push(scope)});
  for(const [threadId,conversationId] of [['ordinary',''],['employee','employee-bound'],['empty','']]){
    if(threadId!=='empty'){
      const file=path.join(root,'runtime','conversation-topics',createHash('sha256').update(threadId).digest('hex'),'topics.json');
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,JSON.stringify([{id:'trace',title:'共同事项',summary:'保留的事实',at:old,turnId:'original-turn'}]));
    }
    let response;
    await route({method:'GET'},{writeHead(){},end(body){response=JSON.parse(body);}},
      new URL('http://localhost/api/session/status-panel?section=topics&delta=1&'+new URLSearchParams({threadId,conversationId})));
    const calls=[];
    const client={subscribe:()=>()=>{},request:async(method,params)=>{calls.push({method,params});return {turn:{id:'target-turn'}};}};
    for(const firstHandoff of [true,false]){
      await startDirectTurn(client,{threadId:'provider',input:[{type:'text',text:'新的输入'}]},
        {topics:writer,publicThreadId:threadId,firstHandoff});
      await writer.finish(threadId,'target-turn','completed');
    }
    const starts=calls.filter(call=>call.method==='turn/start');
    const got=JSON.parse(starts[0].params.additionalContext['negus.conversationHandoff'].value);
    assert.deepEqual(got.map(x=>x.id),response.order);
    assert.equal(starts[1].params.additionalContext['negus.conversationHandoff'],undefined);
    if(threadId==='empty')assert.deepEqual(got,[]);
    else{
      const rows=response.rows, item=got[0].items[0];
      assert.equal(got.length,1);
      assert.deepEqual(item.results,rows[0].items[0].results);
      assert.deepEqual(item.sources,[{id:'trace',at:old,turnId:'original-turn'}]);
      assert.equal(JSON.stringify(got).match(/保留的事实/gu)?.length,1);
    }
  }
  assert.deepEqual(seen,[{threadId:'ordinary',conversationId:''},{threadId:'employee',conversationId:'employee-bound'},{threadId:'empty',conversationId:''}]);
});

test('产品日结仅使用该事项当天的轮次展示产物和步骤',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'negus-daily-matter-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const writer=topicWriter(root),id='daily-thread';
  const file=path.join(root,'runtime','conversation-topics',createHash('sha256').update(id).digest('hex'),'topics.json');
  const now=new Date(), yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12);
  const matter={id:'matter',title:'详情面板',mainline:'调整详情',stage:'验证中',dailyCategory:'product',summary:'核对标题'};
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,JSON.stringify([{...matter,at:yesterday.toISOString(),turnIds:['earlier','a','b'],turnId:'b',dailyTurnIds:['a','b']}]));
  for(const turn of ['c','d']){
    const {draft}=await writer.prepare(id);writer.bind(id,turn,draft);
    await fs.writeFile(draft,JSON.stringify(matter));await writer.finish(id,turn,'completed');
  }
  const rows=JSON.parse(await fs.readFile(file,'utf8'));
  assert.deepEqual(rows[0].dailyTurnIds,['c','d']);
  assert.deepEqual(projectTopics(rows,now).find(row=>row.kind==='daily').matters[0].turnIds,['a','b']);
});
