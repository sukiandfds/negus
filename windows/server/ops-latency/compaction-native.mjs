import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

// Worker only. One read of existing Codex traces, never a request to the
// runtime. Restrict both the index scan and the projection before parsing.
export function nativeCompactionEvents(home, thread, turn, mark) {
  let db;
  try {
    if (!home || !thread || !turn) return mark('native_unavailable');
    db = new DatabaseSync(path.join(home,'logs_2.sqlite'), {readOnly:true, timeout:0});
    const rows = db.prepare(`SELECT ts, ts_nanos, substr(feedback_log_body,1,2048) AS prefix
      FROM logs WHERE id IN (SELECT id FROM logs INDEXED BY idx_logs_thread_id_ts
        WHERE thread_id=? ORDER BY ts DESC,ts_nanos DESC,id DESC LIMIT 256)
      AND target='codex_http_client::client'
      ORDER BY ts DESC,ts_nanos DESC,id DESC LIMIT 32`).all(thread);
    let response = false, n = 0;
    for (const {ts,ts_nanos,prefix} of rows.reverse()) {
      if (!prefix || !prefix.includes('codex.op="compact"') ||
          /\bturn\.id="?([\w.:-]+)/.exec(prefix)?.[1] !== turn) continue;
      const at = ts*1000 + Math.floor(ts_nanos/1e6);
      if (!Number.isSafeInteger(at) || at <= 0) continue;
      const status = /\bstatus=(\d{3})\b/.exec(prefix)?.[1];
      const result = status || (/\bis_timeout=true\b/.test(prefix) ? 'timeout'
        : /\bis_connect=true\b/.test(prefix) ? 'connect' : /\bis_timeout=false\b/.test(prefix) ? 'failure' : '');
      if (!result) continue;
      if (status && !response) {
        mark('first_http_response',{at,id:status});
        response = true;
      }
      mark('http_result',{at,id:(++n) + '/' + result});
    }
    if (!n) mark('http_unobserved');
    if (rows.length === 32) mark('http_window_full');
  } catch { mark('native_unavailable'); }
  finally { try { db?.close(); } catch {} }
}
