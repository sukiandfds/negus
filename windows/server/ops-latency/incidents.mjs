import { presenceStages, summarizeLatency } from './timeline.mjs';

export const incidentSchema = `
  CREATE INDEX IF NOT EXISTS latency_attempt_at ON attempts(at);
  CREATE INDEX IF NOT EXISTS latency_turn_subject ON attempts(thread || '/' || turn);
  CREATE TABLE IF NOT EXISTS latency_dirty(subject TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS latency_due(id TEXT PRIMARY KEY, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS latency_due_at ON latency_due(at);
  CREATE TABLE IF NOT EXISTS latency_incidents (
    id TEXT PRIMARY KEY, record TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS latency_open ON latency_incidents(state,at,id);
  CREATE INDEX IF NOT EXISTS latency_record ON latency_incidents(record);
  CREATE TRIGGER IF NOT EXISTS latency_new_attempt AFTER INSERT ON attempts BEGIN
    INSERT OR IGNORE INTO latency_dirty VALUES(NEW.id);
  END;
  CREATE TRIGGER IF NOT EXISTS latency_link_attempt AFTER UPDATE OF turn ON attempts BEGIN
    INSERT OR IGNORE INTO latency_dirty VALUES(NEW.id);
  END;
  CREATE TRIGGER IF NOT EXISTS latency_new_stage AFTER INSERT ON stages BEGIN
    INSERT OR IGNORE INTO latency_dirty VALUES(NEW.subject);
  END;`;

export const turnSubject = (thread,turn) => thread + '/' + turn;

export function incidentIndex(conn) {
  const eventsFor = conn.prepare('SELECT * FROM stages WHERE subject IN (?,?) ORDER BY at,rowid LIMIT 257');
  const presenceFor = conn.prepare(`SELECT stage,at FROM stages WHERE subject=? AND stage IN
    (${[...presenceStages].map(s=>`'${s}'`).join(',')}) ORDER BY at,rowid LIMIT 257`);
  const tail = conn.prepare('SELECT * FROM stages WHERE subject=? AND stage=? ORDER BY at DESC LIMIT ?');
  const important = new Map([['terminal',1],['submit_failed',1],['delivery_expected',1],['delivery_start',1],
    ['delivery_complete',1],['delivery_failed',1],['rendered',8],['client_received',8],['client_applied',8],
    ['body_pushed',8],['background',1],['foreground',1],['client_left',1],['connected',1],['disconnected',1],
    ['question',16],['question_resolved',16],['history_error',1],['automatic_input_response',1],['runtime_ack',1]]);
  const byAttempt = conn.prepare('SELECT * FROM attempts WHERE id=?');
  const byTurn = conn.prepare(`SELECT * FROM attempts WHERE thread || '/' || turn=? LIMIT 64`);
  const take = conn.prepare('DELETE FROM latency_dirty WHERE rowid IN (SELECT rowid FROM latency_dirty ORDER BY rowid LIMIT 256) RETURNING subject');
  const due = conn.prepare('SELECT id FROM latency_due WHERE at<=? ORDER BY at LIMIT 64');
  const backlog = conn.prepare('SELECT EXISTS (SELECT 1 FROM latency_dirty) AS pending');
  const updateDue = conn.prepare('INSERT OR REPLACE INTO latency_due VALUES(?,?)');
  const clearDue = conn.prepare('DELETE FROM latency_due WHERE id=?');
  const upsert = conn.prepare(`INSERT INTO latency_incidents VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET state=CASE WHEN excluded.state='recovered' THEN 'recovered' ELSE latency_incidents.state END
    WHERE excluded.state<>latency_incidents.state AND latency_incidents.state='open'`);
  const recover = conn.prepare(`UPDATE latency_incidents SET state='recovered' WHERE id=? AND state='open'`);
  const discard = conn.prepare(`DELETE FROM latency_incidents WHERE id=? AND record=? AND state='open'`);
  const hasMessage = conn.prepare("SELECT 1 FROM attempts WHERE thread=? AND turn=? AND origin NOT IN ('runtime','automatic') LIMIT 1");

  function describe(row,now) {
    const subject = row.turn ? turnSubject(row.thread,row.turn) : row.id;
    const all = eventsFor.all(row.id,subject);
    const truncated = all.length > 256;
    const unique = new Map(all.slice(0,256).map(e=>[JSON.stringify([e.subject,e.stage,e.id]),e]));
    if (truncated) for (const [stage,limit] of important) {
      for (const key of new Set([row.id,subject])) for (const event of tail.all(key,stage,limit))
        unique.set(JSON.stringify([event.subject,event.stage,event.id]),event);
    }
    const receipts = new Set(['rendered','client_received','client_applied']);
    const events = [...unique.values()].sort((a,b)=>a.at-b.at).filter(e => e.subject === row.id ||
      (!receipts.has(e.stage) || ['runtime','automatic'].includes(row.origin) && !hasMessage.get(row.thread,row.turn))
      && e.at >= row.at && (!e.page || !row.page || e.page === row.page)).map(e => ({
      stage:e.stage,id:e.id,at:e.at,instance:e.instance,page:e.page,elapsed:e.elapsed,status:e.status,eventNo:e.event_no,clientWall:e.client_wall,
    }));
    const own = events.some(e => e.stage === 'rendered' && e.page === row.page && e.elapsed !== null);
    const presence = truncated && row.page ? presenceFor.all(row.id) : events.filter(e=>presenceStages.has(e.stage));
    const timeline = summarizeLatency(row,own ? events.filter(e => !['rendered','client_received','client_applied'].includes(e.stage) || e.page === row.page) : events,
      now,presence.length > 256 ? null : presence);
    return { ...timeline, events, truncated };
  }

  function update(now) {
    let changed = 0;
    const rows = new Map();
    for (const { subject } of take.all()) {
      const row = byAttempt.get(subject);
      if (row) rows.set(row.id,row);
      if (subject.includes('/')) for (const linked of byTurn.all(subject)) rows.set(linked.id,linked);
    }
    for (const { id } of due.all(now)) {
      const row = byAttempt.get(id);
      if (row) rows.set(id,row);
      else clearDue.run(id);
    }
    for (const row of rows.values()) {
      if (['runtime','automatic'].includes(row.origin) && row.turn && hasMessage.get(row.thread,row.turn)) {
        clearDue.run(row.id);
        changed += conn.prepare('DELETE FROM latency_incidents WHERE record=?').run(row.id).changes;
        continue;
      }
      const { alerts, nextCheckAt, terminal, pageState, foregroundTimeout } = describe(row,now);
      if (nextCheckAt) updateDue.run(row.id,nextCheckAt);
      else clearDue.run(row.id);
      for (const a of alerts) changed += upsert.run(a.id,row.id,a.at,a.kind,a.state).changes;
      if (pageState === 'rendered') changed += recover.run(row.operation + ':first_visible_timeout').changes;
      else if (!foregroundTimeout) changed += discard.run(row.operation + ':first_visible_timeout',row.id).changes;
      if (terminal === 'completed') changed += recover.run(row.operation + ':execution_exception').changes;
    }
    return { changed, pending:!!backlog.get().pending };
  }

  return { update, describe, pending:() => !!backlog.get().pending };
}
