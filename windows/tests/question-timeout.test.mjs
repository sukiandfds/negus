import test from 'node:test';
import assert from 'node:assert/strict';
import {createExecutionTracker} from '../server/execution/execution-tracker.mjs';

function setup(t, flags={}) {
  t.mock.timers.enable({apis:['setTimeout','Date']});
  const events=[], replies=[];
  const tracker=createExecutionTracker({broadcast:e=>events.push(e)});
  const emit=(method,params,extra)=>tracker.handleProtocolMessage({method,params:{threadId:'test',turnId:'run',...params},...extra});
  emit('turn/started',{turn:{id:'run'}});
  const ask=()=>emit('item/tool/requestUserInput',{questions:[{id:'q',question:'先看哪一项？',...flags}]},
    {id:0,[Symbol.for('negus.nativeInput')]:{answer:a=>replies.push(a)}});
  return {ask,events,replies,tracker,emit};
}
test('【测试】同步提问离页后空答续办，输入刷新期限，零号请求只结束一次',t=>{
  const {ask,tracker,replies,events}=setup(t);
  ask();
  t.mock.timers.tick(29000);
  tracker.questions.touch(tracker.questions.get('test'));
  t.mock.timers.tick(29999);
  assert.deepEqual(replies,[]);
  t.mock.timers.tick(1);
  assert.deepEqual(replies,[{}]);
  assert.equal(tracker.getStatus('test').phase,'working');
  assert.equal(events.filter(e=>e.type==='user_input_resolved').length,1);
});
for(const flag of ['isSecret','isRequired','requiresAuthorization','stop','completed','interrupted','newTurn']){
  test('【测试】超时不唤醒 '+flag,t=>{
    const {ask,tracker,replies,emit}=setup(t,{[flag]:true});
    ask();
    if(flag==='stop') tracker.recordUserStop('test','run');
    if(flag==='newTurn') emit('turn/started',{turn:{id:'next'}});
    if(['completed','interrupted'].includes(flag)) emit('turn/completed',{turn:{id:'run',status:flag}});
    t.mock.timers.tick(60000);
    assert.deepEqual(replies,[]);
    assert.equal(!!tracker.questions.get('test'),flag.startsWith('is')||flag==='requiresAuthorization');
  });
}
