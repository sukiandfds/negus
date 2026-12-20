import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const publicRow = r => ({id:r.id, projectId:r.project, threadId:r.thread, callId:r.callId, actor:r.actor,
  agentId:r.agent, employeeName:r.employeeName, tool:r.tool, state:r.state, text:r.input, acceptance:r.acceptance,
  result:r.answer, error:r.error, createdAt:r.created, updatedAt:r.updated});

// Historical work remains readable after retiring the offline executor.
export function openLegacyTaskLedger({projectRoot}) {
  const file=path.join(projectRoot,'runtime','external-work','ledger.sqlite');
  let db;
  const ledger=()=>db || (existsSync(file) ? db=new DatabaseSync(file,{readOnly:true}) : null);
  const rows=(sql,...args)=>(ledger()?.prepare(sql).all(...args)||[]).map(publicRow);
  return {close: () => db?.close(),
    tasks:project=>rows("SELECT * FROM work WHERE project=? AND tool='task_create' ORDER BY created DESC",project),
    forCall:(project,call)=>{const r=ledger()?.prepare('SELECT * FROM work WHERE project=? AND callId=?').get(project,call);return r && publicRow(r);},
  };
}
