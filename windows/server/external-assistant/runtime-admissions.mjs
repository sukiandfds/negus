import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const fileFor = root => path.join(root, 'runtime/external-work/receipts.sqlite');
export const isRuntimeAdmission = id => typeof id === 'string' && id.startsWith('runtime:');

// Run credentials stay in memory. Record only the identity and project of
// admitted work so a queued submission or approval keeps its original scope.
export function recordRuntimeAdmission(root, { id, actor, upstream }, projects) {
  const file = fileFor(root);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS runtime_admissions (
      credential TEXT, actor TEXT, project TEXT, upstream TEXT, PRIMARY KEY(credential, actor, project)
    )`);
    const record = db.prepare('INSERT OR IGNORE INTO runtime_admissions VALUES (?,?,?,?)');
    const source = upstream ? JSON.stringify(upstream) : null;
    for (const { projectId } of projects) record.run(id, actor, projectId, source);
  } finally { db.close(); }
}

export function readRuntimeAdmission(root, id, actor, projectId) {
  let db;
  try {
    db = new DatabaseSync(fileFor(root), { readOnly: true });
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='runtime_admissions' AND type='table'").get()) return;
    const admission = db.prepare('SELECT upstream FROM runtime_admissions WHERE credential=? AND actor=? AND project=?')
      .get(id, actor, projectId);
    if (admission) return { upstream: JSON.parse(admission.upstream) };
  } catch (error) {
    if (error.errcode !== 14) throw error; // No receipt database yet.
  } finally {
    db?.close();
  }
}
