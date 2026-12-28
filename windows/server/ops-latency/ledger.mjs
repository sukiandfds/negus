import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { nativeCompactionEvents } from './compaction-native.mjs';
import { latencyNow } from './clock.mjs';
import { stages } from './timeline.mjs';
import { incidentIndex, incidentSchema, turnSubject } from './incidents.mjs';

const cleanId = value => typeof value === 'string' && /^[A-Za-z0-9_.:@-]{1,240}$/.test(value) ? value : '';
const pageId = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) ? value : '';
const hash = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
const statusCodes = new Set(['completed','failed','interrupted','unknown','EACCES','EPERM','EIO','ENOENT','EBUSY','invalid_history','read_failed']);
const day = 86_400_000;

const wall = v => Number.isSafeInteger(v) && v > 0 ? v : null;
const duration = v => Number.isSafeInteger(v) && v >= 0 && v < day ? v : null;
const badQuery = () => Object.assign(new Error('请按员工或会话查询，时间范围最多七天'), { statusCode:400, publicWorkError:true });

export function createLatencyLedger({ root, now = latencyNow, enabled = true, capacity = 4096, onIncidentChange = () => {} } = {}) {
  const instance = randomUUID();
  const openedAt = now();
  let db, incidents, dueTimer;
  let timer;
  let pending = [];
  let lost = 0;
  let recorded = 0;
  let batchMs = 0;
  let lastPrune = 0;
  let closed = false;

  function database() {
    if (db) return db;
    const dir = path.join(root, 'runtime', 'usage');
    mkdirSync(dir, { recursive:true, mode:0o700 });
    const connection = new DatabaseSync(path.join(dir, 'assistant-latency.sqlite'), { timeout:0 });
    try {
      connection.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
        CREATE TABLE IF NOT EXISTS attempts (
          id TEXT PRIMARY KEY, operation TEXT NOT NULL, employee TEXT NOT NULL, thread TEXT NOT NULL,
          conversation TEXT NOT NULL, turn TEXT NOT NULL DEFAULT '', page TEXT NOT NULL, at INTEGER NOT NULL, origin TEXT NOT NULL, browser_attempt TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS latency_employee ON attempts(employee,at);
        CREATE INDEX IF NOT EXISTS latency_thread ON attempts(thread,at);
        CREATE INDEX IF NOT EXISTS latency_turn ON attempts(thread,turn);
        CREATE INDEX IF NOT EXISTS latency_operation ON attempts(operation,at);
        CREATE INDEX IF NOT EXISTS latency_browser_attempt ON attempts(browser_attempt,page);
        CREATE TABLE IF NOT EXISTS latency_aliases (operation TEXT PRIMARY KEY, target TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS latency_alias_target ON latency_aliases(target);
        CREATE TABLE IF NOT EXISTS latency_bodies (
          subject TEXT NOT NULL, item TEXT NOT NULL, attempt TEXT, event_no INTEGER, at INTEGER NOT NULL,
          PRIMARY KEY(subject,item)
        );
        CREATE INDEX IF NOT EXISTS latency_body_at ON latency_bodies(at);
        CREATE TABLE IF NOT EXISTS stages (
          subject TEXT NOT NULL, stage TEXT NOT NULL, id TEXT NOT NULL, instance TEXT NOT NULL,
          at INTEGER NOT NULL, page TEXT NOT NULL, elapsed INTEGER, status TEXT, event_no INTEGER, client_wall INTEGER,
          PRIMARY KEY(subject,stage,id)
        );
        CREATE INDEX IF NOT EXISTS latency_stage_at ON stages(at);
        CREATE INDEX IF NOT EXISTS latency_stage_tail ON stages(subject,stage,at);
        CREATE TABLE IF NOT EXISTS latency_losses(instance TEXT PRIMARY KEY, count INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS latency_queries(at INTEGER NOT NULL, actor TEXT NOT NULL, source TEXT NOT NULL, result TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS latency_query_at ON latency_queries(at);
        ${incidentSchema}`);
    } catch (error) { connection.close(); throw error; }
    db = connection;
    incidents = incidentIndex(connection);
    return db;
  }

  const operationFor = (thread, submission) => hash('submission', thread, submission);
  const schedule = () => {
    if (timer || closed) return;
    timer = setTimeout(() => { timer = undefined; flush(256); if (pending.length) schedule(); }, 100);
    timer.unref?.();
  };
  function enqueue(op, args) {
    if (!enabled || closed) return;
    if (pending.length >= capacity) { lost++; schedule(); return; }
    pending.push({ op, args });
    schedule();
  }

  const sql = {
    body:'INSERT OR IGNORE INTO latency_bodies VALUES(?,?,?,?,?)',
    bodyStage:`INSERT OR IGNORE INTO stages SELECT COALESCE(attempt,subject),
      CASE WHEN attempt IS NULL THEN 'body_attribution_missing' ELSE 'body_pushed' END,
      item,?,at,'',NULL,NULL,event_no,NULL FROM latency_bodies WHERE subject=? AND item=?`,
    begin:'INSERT OR IGNORE INTO attempts(id,operation,employee,thread,conversation,page,at,origin,browser_attempt) VALUES(?,?,?,?,?,?,?,?,?)',
    bind:'UPDATE attempts SET turn=? WHERE id=?',
    ownStage:'INSERT OR IGNORE INTO stages SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM attempts WHERE id=? )',
    lastCompaction:'INSERT OR REPLACE INTO stages VALUES (?,?,?,?,?,?,?,?,?,?)',
    stage:'INSERT OR IGNORE INTO stages VALUES (?,?,?,?,?,?,?,?,?,?)',
    audit:'INSERT INTO latency_queries VALUES(?,?,?,?)',
    queue:'INSERT INTO attempts(id,operation,employee,thread,conversation,page,at,origin,browser_attempt) SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM attempts WHERE operation=?)',
    alias:'INSERT OR REPLACE INTO latency_aliases VALUES(?,?)',
    mark:'INSERT OR IGNORE INTO stages SELECT a.id,?,?,?,?,?,?,?,?,? FROM attempts a WHERE a.id=(SELECT id FROM attempts WHERE operation=COALESCE((SELECT target FROM latency_aliases WHERE operation=?10),?10) ORDER BY at DESC,rowid DESC LIMIT 1)',
    link:'UPDATE attempts SET turn=? WHERE id=(SELECT id FROM attempts WHERE operation=COALESCE((SELECT target FROM latency_aliases WHERE operation=?2),?2) ORDER BY at DESC,rowid DESC LIMIT 1)',
  };
  function flush(limit = capacity) {
    if (!enabled || closed || (!pending.length && !db && !lost)) return;
    const batch = pending.splice(0, limit);
    const start = performance.now();
    try {
      const conn = database();
      conn.exec('BEGIN');
      let changed = 0;
      try {
        const statements = {};
        for (const {op,args} of batch) (statements[op] ||= conn.prepare(sql[op])).run(...args);
        if (lost) conn.prepare('INSERT OR REPLACE INTO latency_losses VALUES(?,?)').run(instance,lost);
        const projected = incidents.update(now());
        changed = projected.changed;
        if (projected.pending) schedule();
        if (now() - lastPrune > 60 * 60_000) {
          const cutoff = now() - 14 * day;
          conn.prepare(`DELETE FROM attempts WHERE rowid IN (SELECT a.rowid FROM attempts a WHERE at<?
            AND NOT EXISTS (SELECT 1 FROM latency_incidents i WHERE i.record=a.id AND i.state='open') LIMIT 1000)`).run(cutoff);
          conn.prepare(`DELETE FROM stages WHERE rowid IN (SELECT s.rowid FROM stages s WHERE at<? AND NOT EXISTS
            (SELECT 1 FROM attempts a JOIN latency_incidents i ON i.record=a.id AND i.state='open'
             WHERE a.id=s.subject OR a.thread || '/' || a.turn=s.subject) LIMIT 1000)`).run(cutoff);
          conn.prepare('DELETE FROM latency_queries WHERE rowid IN (SELECT rowid FROM latency_queries WHERE at<? LIMIT 1000)').run(cutoff);
          conn.prepare(`DELETE FROM latency_incidents WHERE rowid IN (SELECT i.rowid FROM latency_incidents i
            WHERE i.at<? AND NOT EXISTS (SELECT 1 FROM attempts WHERE id=i.record) LIMIT 1000)`).run(cutoff);
          conn.prepare(`DELETE FROM latency_bodies WHERE rowid IN (SELECT b.rowid FROM latency_bodies b WHERE at<?
            AND NOT EXISTS (SELECT 1 FROM latency_incidents i WHERE i.record=b.attempt AND i.state='open') LIMIT 1000)`).run(cutoff);
          conn.prepare(`DELETE FROM latency_aliases WHERE rowid IN (SELECT alias.rowid FROM latency_aliases alias
            WHERE NOT EXISTS (SELECT 1 FROM attempts WHERE operation=alias.target) LIMIT 1000)`).run();
          lastPrune = now();
        }
        conn.exec('COMMIT');
      } catch (error) { conn.exec('ROLLBACK'); throw error; }
      recorded += batch.length;
      if (changed) setImmediate(onIncidentChange);
    } catch (error) {
      lost += batch.length;
      console.warn('[assistant-latency] batch:', error.code || 'write_failed', 'dropped:', batch.length);
    } finally { batchMs += performance.now() - start; }
  }

  // Separate subjects keep diagnostic events out of message/incident timelines.
  function compaction(subject, name, {id = '', at = now(), elapsed, status, eventNo} = {}) {
    if (!/^compact\/[\w.:@-]{1,160}\/[a-f0-9-]{36}$/.test(subject) || !/^[a-z_]{1,32}$/.test(name)) return;
    const last = name === 'last_activity';
    const safeId = /^[\w.:@/-]{0,160}$/.test(id) ? id : '';
    enqueue(last ? 'lastCompaction' : 'stage',[subject,'compact_' + name,last ? '' : safeId,
      instance,wall(at) ?? now(),'',duration(elapsed),last ? safeId : statusCodes.has(status) ? status : null,wall(eventNo),null]);
  }
  function compactionNative(subject, home, thread, turn) {
    nativeCompactionEvents(home,thread,turn,(name,fields) => compaction(subject,name,fields));
  }

  function stage(subject, name, { id = '', at = now(), page = '', elapsed, status, eventNo, clientWall, client = false } = {}) {
    if (!subject || !stages.has(name)) return;
    enqueue('stage', [subject,name,id,client ? `browser:${page}` : instance,at,page,duration(elapsed),
      statusCodes.has(status) ? status : null, wall(eventNo),wall(clientWall)]);
  }
  function begin({ thread, submission, employee, conversation, browser, at = now(), origin = 'message', ensure = false, attemptId }) {
    thread = cleanId(thread);
    if (!enabled || !thread || typeof submission !== 'string' || !submission || submission.length > 240) return '';
    const operation = operationFor(thread,submission);
    const id = pageId(attemptId) || randomUUID();
    const page = pageId(browser?.page);
    enqueue(ensure ? 'queue' : 'begin', [id,operation,cleanId(employee),thread,cleanId(conversation),page,at,origin,pageId(browser?.attempt),...(ensure ? [operation] : [])]);
    if (origin === 'message' || origin === 'task') {
      if (ensure) enqueue('ownStage',[id,'received','',instance,at,'',null,null,null,null,id]);
      else stage(id,'received',{at,elapsed:page ? browser?.elapsed : null,clientWall:page ? browser?.wall : null});
    }
    if (page && browser?.hidden === true) stage(id,'background',{at});
    if (page && browser?.left === true) stage(id,'client_left',{at});
    if (page && browser?.connected === false) stage(id,'disconnected',{at});
    if (page && browser?.connected === true) stage(id,'connected',{at});
    return id;
  }
  function runtimeStart(thread, turn, metadata, at = now()) {
    if (!enabled || !cleanId(thread) || !cleanId(turn)) return;
    const id = turnSubject(thread,turn);
    enqueue('begin',[id,id,cleanId(metadata.employee),thread,cleanId(metadata.conversation),'',at,metadata.automatic ? 'automatic' : 'runtime','']);
    enqueue('bind',[turn,id]);
  }
  function markOperation(thread, submission, name, at = now()) {
    if (enabled && cleanId(thread) && typeof submission === 'string' && submission && submission.length <= 240)
      enqueue('mark',[name,'',instance,at,'',null,name === 'submit_failed' ? 'failed' : null,null,null,operationFor(thread,submission)]);
  }
  function bindOperation(thread, submission, turn) {
    if (enabled && cleanId(thread) && cleanId(turn) && typeof submission === 'string' && submission && submission.length <= 240)
      enqueue('link',[turn,operationFor(thread,submission)]);
  }
  function queueEnter(thread, submission, metadata, browser) {
    if (!enabled || !cleanId(thread) || typeof submission !== 'string' || !submission || submission.length > 240) return;
    const operation = operationFor(thread,submission);
    const id = randomUUID(), at = now(), page = pageId(browser?.page);
    enqueue('queue',[id,operation,cleanId(metadata.employee),thread,cleanId(metadata.conversation),page,at,'message',pageId(browser?.attempt),operation]);
    enqueue('ownStage',[id,'received','',instance,at,'',page ? duration(browser?.elapsed) : null,null,null,null,id]);
    markOperation(thread,submission,'queued',at);
  }
  function queueDispatch(thread, submission, dispatch, at = now()) {
    if (!enabled || !cleanId(thread) || typeof submission !== 'string' || !submission || submission.length > 240) return;
    if (dispatch !== submission) enqueue('alias',[operationFor(thread,dispatch),operationFor(thread,submission)]);
    markOperation(thread,submission,'dequeued',at);
  }
  const bind = (id, turn) => { if (id && cleanId(turn)) enqueue('bind',[turn,id]); };
  const turn = (thread, turnId, name, fields) => {
    if (enabled && cleanId(thread) && cleanId(turnId)) stage(turnSubject(thread,turnId),name,fields);
  };
  function publishBody(thread,turnId,item,attempt,eventNo,at = now()) {
    if (!enabled || !cleanId(thread) || !cleanId(turnId) || !cleanId(item)) return;
    const subject = turnSubject(thread,turnId);
    const owner = pageId(attempt) || null;
    enqueue('body',[subject,item,owner,wall(eventNo),at]);
    stage(subject,'push',{id:item,eventNo,at});
    enqueue('bodyStage',[instance,subject,item]);
  }
  function receipt(input, receivedAt = now()) {
    if (!enabled || !Array.isArray(input) || input.length > 32) return;
    for (const r of input) {
      const page = pageId(r?.page);
      if (!page || !cleanId(r.thread) || !wall(r.wall) || !wall(r.clock) || Math.abs(r.wall - now()) > day) continue;
      const { name } = r;
      const id = cleanId(r.id);
      if (['client_received','client_applied','rendered'].includes(name) && cleanId(r.turn) && id) {
        // A receipt is scoped to an actual pushed body; no arbitrary subject
        // is accepted from the browser. The event can still be in this batch.
        enqueue('receipt',[turnSubject(r.thread,r.turn),name,id,page,receivedAt,r.clock,duration(r.elapsed),wall(r.eventNo),pageId(r.attempt),pageId(r.browserAttempt)]);
      } else if (['background','foreground','disconnected','connected','client_left'].includes(name)
        && pageId(r.browserAttempt)) {
        enqueue('presence',[r.browserAttempt,page,name,receivedAt,r.clock,duration(r.elapsed)]);
      }
    }
  }
  // Receipt statements validate identifiers against the same committed batch.
  sql.receipt = `INSERT OR IGNORE INTO stages
    SELECT COALESCE(b.attempt,b.subject), p.name, b.item || ':' || p.page, 'browser:' || p.page, p.at, p.page,
      CASE WHEN a.page=p.page AND a.browser_attempt=p.browser_attempt AND p.attempt=a.id THEN p.elapsed END,
      NULL,p.event_no,p.tick
    FROM (SELECT ? subject,? name,? item,? page,? at,? tick,? elapsed,? event_no,? attempt,? browser_attempt) p
    JOIN latency_bodies b ON b.subject=p.subject AND b.item=p.item
    LEFT JOIN attempts a ON a.id=b.attempt
    WHERE (p.event_no IS NULL OR b.event_no=p.event_no) AND (p.attempt='' OR p.attempt=b.attempt)
      AND (b.at>=p.at-900000 OR (p.name='rendered' AND EXISTS
        (SELECT 1 FROM latency_incidents i WHERE i.record=COALESCE(b.attempt,b.subject) AND i.state='open')))`;
  sql.presence = `INSERT OR IGNORE INTO stages
    SELECT a.id, p.name, CAST(p.tick AS TEXT), 'browser:' || p.page,
      CASE WHEN p.elapsed IS NOT NULL AND s.elapsed IS NOT NULL THEN
        MAX(a.at,MIN(p.at,a.at+p.elapsed-s.elapsed)) ELSE p.at END,
      p.page, NULL,NULL,NULL,p.tick
    FROM (SELECT ? browser_attempt,? page,? name,? at,? tick,? elapsed) p
    JOIN attempts a ON a.browser_attempt=p.browser_attempt AND a.page=p.page
    LEFT JOIN stages s ON s.subject=a.id AND s.stage='received' AND s.id=''`;

  function query(input, scope) {
    const at = now();
    const choices = (scope.employees || []).map(e => ({ id:e.id, name:e.name })).filter(e => cleanId(e.id));
    const name = typeof input.employee === 'string' ? input.employee.trim().toLowerCase() : '';
    const exact = choices.find(e => e.id.toLowerCase() === name);
    const matches = exact ? [exact] : choices.filter(e => e.name?.toLowerCase().includes(name));
    const allOpen = input.alertsOnly === true && !input.from && !input.to;
    const from = input.from == null || input.from === '' ? (allOpen ? 0 : at - day) : Date.parse(input.from);
    const to = input.to == null || input.to === '' ? at : Date.parse(input.to);
    const thread = cleanId(input.thread);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || (!allOpen && to - from > 7*day)
      || (input.thread && !thread) || (!name && !thread && input.alertsOnly !== true)) throw badQuery();
    if (input.submission && (!thread || typeof input.submission !== 'string' || input.submission.length > 240)) throw badQuery();
    if (thread && !scope.all && !scope.threads?.has(thread)) {
      enqueue('audit',[at,scope.actor,scope.source,'denied']);
      throw Object.assign(new Error('当前身份没有此会话的访问权'), {statusCode:403});
    }
    const audit = (result) => enqueue('audit',[at,scope.actor,scope.source,result]);
    if (name && matches.length !== 1) { audit('candidates'); return { candidates:matches, records:[], dropped:null }; }
    audit('read');
    if (!enabled) return { candidates:matches, records:[], dropped:null, disabled:true };
    flush(256);
    const conn = database();
    const where = ['a.at BETWEEN ? AND ?', "(a.origin NOT IN ('runtime','automatic') OR NOT EXISTS (SELECT 1 FROM attempts other WHERE other.thread=a.thread AND other.turn=a.turn AND other.origin NOT IN ('runtime','automatic')))"];
    const params = [from,to];
    if (name) { where.push('a.employee=?'); params.push(matches[0].id); }
    if (thread) { where.push('a.thread=?'); params.push(thread); }
    if (input.submission) { where.push('a.operation=?'); params.push(operationFor(thread,input.submission)); }
    if (!scope.all && !thread) {
      const authorized = [...(scope.threads || [])];
      if (!authorized.length) return { candidates:matches, records:[], dropped:null };
      where.push('a.thread IN (SELECT value FROM json_each(?))'); params.push(JSON.stringify(authorized));
    }
    const limit = Math.min(100, Math.max(1,Number(input.limit) || 30));
    const filters = where.join(' AND ');
    if (input.alertsOnly) {
      // Only incidents enter this index. A burst of healthy conversations
      // cannot crowd older open incidents out of the query.
      const list = conn.prepare(`SELECT a.*,i.id AS alert_id,i.kind AS alert_kind,i.state AS alert_state,i.at AS alert_at
        FROM latency_incidents i JOIN attempts a ON a.id=i.record WHERE i.state=? AND i.at>=? AND ${filters}
        ORDER BY i.at DESC,i.id DESC LIMIT ?`);
      const hits = list.all('open',0,...params,limit+1);
      if (!input.openOnly && hits.length < limit+1)
        hits.push(...list.all('recovered',allOpen ? at-day : 0,...params,limit+1-hits.length));
      const visible = hits.slice(0,limit);
      const alerts = visible.map(r => ({ id:r.alert_id, kind:r.alert_kind, state:r.alert_state, at:r.alert_at,
        employee:r.employee, thread:r.thread, record:r.id }));
      const records = input.summary ? [] : [...new Map(visible.map(row => [row.id,row])).values()].map(project);
      return result(records,alerts,hits.length > limit);
    }
    const rows = conn.prepare(`SELECT a.* FROM attempts a WHERE ${filters} ORDER BY a.at DESC LIMIT ?`).all(...params,limit+1);
    const records = rows.slice(0,limit).map(project);
    const alerts = [...new Map(records.flatMap(row => row.alerts.map(alert => [alert.id,
      {...alert, employee:row.employee, thread:row.thread, record:row.id }])).reverse()).values()];
    return result(records,alerts,rows.length > limit);

    function project(row) {
      const timeline = incidents.describe(row,at);
      const statuses = conn.prepare('SELECT id,state FROM latency_incidents WHERE id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(timeline.alerts.map(a => a.id)));
      for (const alert of timeline.alerts) alert.state = statuses.find(s => s.id === alert.id)?.state || alert.state;
      return { id:row.id, operation:row.operation, employee:row.employee, thread:row.thread, conversation:row.conversation,
        turn:row.turn, at:row.at, origin:row.origin, ...timeline };
    }
    function result(records,alerts,truncated) {
      return { candidates:name ? matches : [], records, alerts, from,to,
        coverageFrom:scope.all ? conn.prepare('SELECT MIN(at) AS at FROM attempts').get().at : undefined,
        dropped:scope.all ? conn.prepare('SELECT COALESCE(SUM(count),0) AS count FROM latency_losses').get().count : null,
        truncated, pending:pending.length > 0 || incidents.pending() };
    }
  }

  if (enabled) {
    dueTimer = setInterval(() => {
      try {
        const conn = database();
        if (incidents.pending() || conn.prepare('SELECT 1 FROM latency_due WHERE at<=? LIMIT 1').get(now())) flush(256);
      } catch (error) { console.warn('[assistant-latency] deadline:',error.code || 'read_failed'); }
    }, 500);
    dueTimer.unref?.();
  }

  return { compaction, compactionNative, noteLoss(count) { if (Number.isSafeInteger(count) && count > 0) { lost += count; schedule(); } }, begin,bind,stage,turn,receipt,query,flush,runtimeStart,markOperation,bindOperation,queueEnter,queueDispatch,publishBody,openedAt,instance,now, stats:() => ({ lost,recorded,batchMs,queued:pending.length }),
    close() { clearTimeout(timer); clearInterval(dueTimer); flush(); clearTimeout(timer); closed=true; db?.close(); } };
}
