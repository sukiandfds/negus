import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { projectsFor } from './project-data.mjs';
import { externalAccess, denied } from './access.mjs';

export const canSend = (target, projectId) => target && !target.archived && !target.nativeSubagent
  && target.role !== 'project' && (!target.targetProjectId || target.targetProjectId === projectId);

async function verifiedBytes(item, expected) {
  if (item.id !== expected.mediaId) throw denied();
  const bytes = await readFile(item.path);
  if (bytes.length !== expected.size || createHash('sha256').update(bytes).digest('hex') !== expected.sha256) throw denied();
}

export function submissionAccess(root, store, services) {
  const access = externalAccess(root);
  function recover() {
    const stale = store().prepare("UPDATE replies SET state='interrupted' WHERE state='running' RETURNING thread,turn,callId").all();
    for (const {thread,turn,callId} of stale) {
      services.modelProviders.executionRecords.terminal(thread,turn);
      if (callId) services.usage?.settle(callId,'interrupted');
    }
  }

  async function checkSubmission(threadId,submissionId,attachments=[]) {
    const row = store().prepare(`SELECT m.key,r.credential FROM messages m JOIN replies r ON m.id=r.submission
      WHERE m.thread=? AND m.id=? AND m.state!='failed'`).get(threadId,submissionId);
    if (!row) throw denied();
    const [actor,projectId] = JSON.parse(row.key);
    if (!await access.allows({actor,projectId,credentialId:row.credential})) throw denied();
    const [project] = await projectsFor(services.directory(),id=>id===projectId);
    const target = project?.conversations.find(c => c.threadId === threadId);
    if (!canSend(target,projectId)) throw denied();
    const expected = store().prepare('SELECT * FROM submitted_files WHERE submission=? AND project=? ORDER BY position')
      .all(submissionId,projectId);
    if (expected.length !== attachments.length) throw denied();
    for (const [index,item] of attachments.entries()) await verifiedBytes(item,expected[index]);
  }

  return { recover, checkSubmission };
}
