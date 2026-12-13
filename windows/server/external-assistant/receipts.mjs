import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const conflict = message => Object.assign(Error(message), { publicWorkError: true });

// One claim per identity and request, even across concurrent MCP connections.
// A process exit after dispatch leaves an explicit pending receipt instead of replaying the action.
export function writeReceipts(root) {
  let db;
  const running = new Map();
  return async (name, args, ctx, run) => {
    if (!ctx.requestId) return run();
    if (!db) {
      const dir = path.join(root, 'runtime/external-work');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      db = new DatabaseSync(path.join(dir, 'receipts.sqlite'));
      db.exec('CREATE TABLE IF NOT EXISTS writes (id TEXT PRIMARY KEY,digest TEXT,callId TEXT,result TEXT)');
    }
    const id = JSON.stringify([ctx.credentialId, args.project, name, ctx.requestId]);
    const digest = createHash('sha256').update(JSON.stringify(args)).digest('hex');
    const claim = db.prepare('INSERT OR IGNORE INTO writes VALUES(?,?,?,NULL)').run(id, digest, ctx.callId);
    if (!claim.changes) {
      const row = db.prepare('SELECT * FROM writes WHERE id=?').get(id);
      if (row.digest !== digest) throw conflict('同一 requestId 的参数发生变化');
      const pending = running.get(id);
      if (pending) return {...await pending, originalCallId:row.callId, replayed:true};
      if (!row.result) throw conflict('请先核对原调用 ' + row.callId);
      return { ...JSON.parse(row.result), originalCallId: row.callId, replayed: true };
    }
    try {
      const pending = Promise.resolve().then(run);
      running.set(id,pending);
      const result = await pending;
      db.prepare('UPDATE writes SET result=? WHERE id=?').run(JSON.stringify(result ?? {}), id);
      return result;
    } catch (error) {
      if (error.statusCode === 403 || error.statusCode === 400) db.prepare('DELETE FROM writes WHERE id=?').run(id);
      throw error;
    } finally {
      running.delete(id);
    }
  };
}
