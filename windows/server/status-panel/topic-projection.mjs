const clean=value=>typeof value==='string'?value.trim():'';
export const localDay=value=>{
  if(!value)return '';
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return '';
  const year=date.getFullYear(),month=String(date.getMonth()+1).padStart(2,'0'),day=String(date.getDate()).padStart(2,'0');
  return `${year}-${month}-${day}`;
};
const categoryLabel={product:'产品推进',longTerm:'长期规则/定时任务',other:'其他交流'};
function dailyCategory(item){
  const explicit=clean(item?.dailyCategory||item?.category);
  if(['product','product_progress','产品推进','产品','development'].includes(explicit))return 'product';
  if(['longTerm','long-term','long_term','schedule','长期规则/定时任务','长期规则','定时任务','maintenance'].includes(explicit))return 'longTerm';
  if(['other','其他交流','chat'].includes(explicit))return 'other';
  const text=[item?.title,item?.stage,item?.requirement].map(clean).join(' ');
  if(/长期|定时|规则/.test(text))return 'longTerm';
  if(item?.requirement || (Array.isArray(item?.actions)&&item.actions.some(action=>['change','commit'].includes(action?.kind))))return 'product';
  if(/需求|改动|提交|上线|发布|验证|测试|开发|排查|分析|交付/.test(text))return 'product';
  return 'other';
}

// Work on civil dates, so a DST day counts once even when it is not 24 hours.
const civil=day=>new Date(day+'T00:00:00Z');
const stamp=date=>date.toISOString().slice(0,10);
const shift=(day,days)=>{const date=civil(day);date.setUTCDate(date.getUTCDate()+days);return stamp(date);};
const dayOf=source=>localDay(source.at)||(clean(source.day) && localDay(source.day+'T12:00:00')===source.day?source.day:'');
const actionKey=a=>JSON.stringify([a.kind,a.ref,a.text,a.at]);
const unique=list=>[...new Set(list)];
const strings=value=>Array.isArray(value)?unique(value.map(clean).filter(Boolean)):[];
const lines=value=>clean(value).split(/[；;。\n]+/u).map(clean).filter(Boolean);
const pendingLine=line=>/^(?:仍|尚|目前|后续)?(?:待|下一步|还需|需要继续|未(?:上线|发布|验证|验收|部署|提交|处理|完成|核验|解决))/u.test(line);
const decisionLine=line=>/^(?:已)?(?:决定|约定|选定|确定|采用)(?!已|完成|通过|成功|失败)/u.test(line);
const byTime=(a,b)=>Date.parse(a.at)-Date.parse(b.at);
export function topicHighlights(input,previous){
  if(!input && !previous)return undefined;
  const decisions=unique([...strings(previous?.decisions),...strings(input?.decisions)]);
  const results=unique([...strings(previous?.results),...strings(input?.results)]);
  const pending=Array.isArray(input?.pending)?strings(input.pending):previous?.pending;
  if(!decisions.length&&!results.length&&!pending)return undefined;
  return {decisions,results,...(pending && {pending})};
}
export function topicCalendar(now=new Date()){
  const date=new Date(now), today=localDay(date);
  date.setHours(24,0,0,0);
  return {today,validUntil:date.getTime()};
}
function bucket(day,calendar){
  if(!day || day>=calendar.today)return null;
  if(day>=calendar.dailyStart)return {kind:'daily',key:day};
  if(day>=calendar.weeklyStart){
    const monday=shift(day,-((civil(day).getUTCDay()+6)%7));
    return {kind:'weekly',key:monday,end:shift(monday,6)};
  }
  return {kind:'monthly',key:day.slice(0,7)};
}

export function projectTopics(rows,now=new Date()){
  const {today}=topicCalendar(now), first=civil(today.slice(0,7)+'-01');
  first.setUTCMonth(first.getUTCMonth()-1);
  const calendar={today,dailyStart:shift(today,-7),weeklyStart:stamp(first)};
  const grouped=new Map(), details=[], coveredDays=new Set();
  const add=(source,day,category,actions,record)=>{
    const period=bucket(day,calendar), key=`${period.kind}:${period.key}:${category}`;
    const group=grouped.get(key)||{id:key,kind:period.kind,category,title:categoryLabel[category],
      ...(period.kind==='daily'?{day}:{period}),at:source.at,records:[],actions:new Map()};
    if(!group.at||(source.at&&byTime(source,group)>0))group.at=source.at;
    group.records.push(record);
    for(const action of actions)group.actions.set(actionKey(action),action);
    grouped.set(key,group);
  };
  for(const row of rows){
    if(row.kind==='daily')continue;
    // A historical snapshot must never inherit stage, category, or actions from a future row.
    const history=Array.isArray(row.history)?row.history:[];
    const {history:_history,...current}=row;
    const raw=[...history.map(snapshot=>({...snapshot,id:row.id})),current];
    const ordered=raw.map(source=>({source,day:dayOf(source)})).sort((a,b)=>a.day.localeCompare(b.day)||byTime(a.source,b.source));
    const done=new Set(), actionsByDay=new Map(), undatedActions=new Set(), categories=new Map();
    for(const {source,day} of ordered){
      const period=bucket(day,calendar);
      if(period && period.kind!=='daily')categories.set(period.key,dailyCategory(source));
    }
    for(const {source,day} of ordered){
      for(const a of Array.isArray(source.actions)?source.actions:[]){
        if(!['change','commit'].includes(a?.kind)||!clean(a.text)||!clean(a.ref))continue;
        const actionDay=localDay(a.at)||day, action={kind:a.kind,text:clean(a.text),ref:clean(a.ref),at:a.at||null};
        const actions=actionsByDay.get(actionDay)||new Map();
        const key=actionKey(action);
        if(!a.at && undatedActions.has(key))continue;
        if(!a.at)undatedActions.add(key);
        actions.set(key,action);actionsByDay.set(actionDay,actions);
      }
    }
    for(const {source,day} of ordered){
      const originalCategory=dailyCategory(source), period=bucket(day,calendar);
      const category=period && categories.get(period.key)||originalCategory, parts=lines(source.summary);
      const facts=parts.filter(line=>!pendingLine(line)&&!done.has(line));
      if(day)for(const line of parts)if(!pendingLine(line))done.add(line);
      const actions=[...(actionsByDay.get(day)?.values()||[])];
      actionsByDay.delete(day);
      if(!period){
        details.push({...source,day,actions});
        continue;
      }
      coveredDays.add(`${day}:${originalCategory}`);
      add(source,day,category,actions,{source,facts,actions});
    }
    // Old rows may still carry a dated action for which no daily snapshot survives.
    for(const [day,byKey] of actionsByDay){
      if(!bucket(day,calendar))continue;
      const actions=[...byKey.values()], at=actions.find(a=>a.at)?.at;
      const source={id:row.id,title:'已记录的改动',at,actionsOnly:true};
      add(source,day,categories.get(bucket(day,calendar).key)||dailyCategory({actions}),actions,{source,facts:[],actions});
    }
  }
  for(const row of rows){
    if(row.kind!=='daily')continue;
    const day=clean(row.day)||dayOf(row), category=dailyCategory(row);
    if(coveredDays.has(`${day}:${category}`))continue; // old materialized day rows duplicate raw snapshots
    if(!bucket(day,calendar)){details.push({...row,day});continue;}
    const actions=Array.isArray(row.actions)?row.actions.filter(action=>!localDay(action?.at)||localDay(action.at)===day):[];
    add(row,day,category,actions,{source:row,facts:lines(row.summary).filter(line=>!pendingLine(line)),actions});
  }
  const periods=[...grouped.values()].map(({records,actions,...group})=>{
    const sources=records.map(record=>record.source);
    const requirements=unique(sources.map(source=>clean(source.requirement)).filter(Boolean));
    const {kind}=group;
    const daily=()=>{
      const facts=unique(sources.map(source=>clean(source.summary)).filter(Boolean));
      const stages=unique(sources.map(source=>clean(source.stage)).filter(Boolean));
      return {...group,mainline:'按本地日期汇总已记录事实',summary:facts.join('；')||'已记录事实',
        ...(requirements.length?{requirement:requirements.join('、')}:{}),
        ...(stages.length?{stage:stages.join('、')}:{}),actions:[...actions.values()]};
    }
    if(kind==='daily' && group.category!=='product')return daily();
    const byMatter=new Map();
    for(const record of records){
      const {source}=record, key=source.kind==='daily'?'legacy':source.id;
      const entries=byMatter.get(key)||[];entries.push(record);byMatter.set(key,entries);
    }
    const items=[...byMatter].map(([id,entries])=>{
      entries.sort((a,b)=>byTime(a.source,b.source));
      const snapshots=entries.filter(entry=>!entry.source.actionsOnly);
      const latest=(snapshots.at(-1)||entries.at(-1)).source;
      const hasFacts=source=>source.highlights?.decisions?.length||source.highlights?.results?.length;
      const decisions=unique(snapshots.flatMap(({source,facts})=>hasFacts(source)?strings(source.highlights.decisions):facts.filter(decisionLine)));
      const results=unique(snapshots.flatMap(({source,facts})=>hasFacts(source)?strings(source.highlights.results):facts.filter(line=>!decisionLine(line))));
      const pending=latest.highlights?.pending??lines(latest.summary).filter(pendingLine);
      const dailyFields=kind==='daily'?{at:entries.at(-1).source.at,summary:clean(latest.summary),
        turnIds:unique(snapshots.flatMap(({source})=>source.dailyTurnIds||[source.turnId].filter(Boolean)))}:{};
      return {...dailyFields,id,title:latest.kind==='daily'?'历史日结保留的要点':latest.title,stage:latest.stage,decisions,results,pending,
        requirements:unique((kind==='daily'?[...snapshots].reverse():snapshots).map(({source})=>clean(source.requirement)).filter(Boolean)),
        actions:[...new Map(entries.flatMap(({actions})=>actions.map(action=>[actionKey(action),action]))).values()],
        sources:entries.map(({source})=>({id:source.id,at:source.at,day:dayOf(source),turnId:source.turnId,summary:source.summary,requirement:source.requirement}))};
    });
    if(kind==='daily')return {...daily(),matters:items.sort((a,b)=>byTime(b,a))};
    return {...group,mainline:kind==='weekly'?'按自然周汇总':'按自然月汇总',
      summary:items.map(item=>item.title).join('、'),items};
  });
  const order=row=>row.kind==='weekly'||row.kind==='monthly'?row.period.key:row.day;
  return [...details,...periods].sort((a,b)=>order(b).localeCompare(order(a))||byTime(b,a));
}
