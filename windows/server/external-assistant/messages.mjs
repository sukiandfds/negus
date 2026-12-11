import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {submissionIdOf} from '../message-identity.mjs';

const identity={authorId:'external:muse',authorName:'Muse',displaySourceAgentId:'external:muse'};
export function externalMessages(root){
  let db;
  function store(){
    if(!db){
      const dir=path.join(root,'runtime','external-work');
      mkdirSync(dir,{recursive:true,mode:0o700});
      db=new DatabaseSync(path.join(dir,'messages.sqlite'));
      db.exec('CREATE TABLE IF NOT EXISTS messages (key TEXT PRIMARY KEY, thread TEXT NOT NULL, digest TEXT NOT NULL, id TEXT UNIQUE NOT NULL, state TEXT NOT NULL)');
      db.exec('CREATE TABLE IF NOT EXISTS submitted_files (submission TEXT PRIMARY KEY, project TEXT NOT NULL, mediaId TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL)');
      db.exec('CREATE INDEX IF NOT EXISTS submitted_files_project ON submitted_files(project,mediaId)');
      db.exec('CREATE TABLE IF NOT EXISTS started_turns (thread TEXT NOT NULL, turn TEXT NOT NULL, submission TEXT NOT NULL, PRIMARY KEY(thread,turn))');
    }
    return db;
  }
  const actorFor=(thread,id)=>{
    if(typeof id!=='string' || !id.startsWith('muse-'))return null;
    const row=store().prepare('SELECT f.mediaId FROM messages m LEFT JOIN submitted_files f ON f.submission=m.id WHERE m.thread=? AND m.id=?').get(thread,id);
    return row ? (row.mediaId ? {...identity,authorName:'00'} : identity) : null;
  };
  const fileFor = id => store().prepare('SELECT mediaId FROM submitted_files WHERE submission=?').get(id)?.mediaId;
  return {actorFor,submittedFile(project,id){
    return store().prepare("SELECT f.sha256,f.size FROM submitted_files f JOIN messages m ON m.id=f.submission WHERE f.project=? AND f.mediaId=? AND m.state='accepted'").get(project,id);
  },recordStartedTurn(thread,id,reply){
    const turn=reply?.turn?.id || reply?.turnId;
    if(!turn || reply?.status==='steered' || !actorFor(thread,id))return;
    store().prepare('INSERT OR IGNORE INTO started_turns VALUES(?,?,?)').run(thread,turn,id);
  },ownsTurn(thread,turn,actor){
    const row=store().prepare('SELECT m.key FROM started_turns t JOIN messages m ON m.id=t.submission AND m.thread=t.thread WHERE t.thread=? AND t.turn=?').get(thread,turn);
    return !!row && JSON.parse(row.key)[0]===actor;
  },decorate(thread,session){
    if(!session)return session;
    const decorate=m=>{const actor=m.role==='user' && actorFor(thread,submissionIdOf(m));return actor?{...m,...actor}:m;};
    return {...session,...(session.messages&&{messages:session.messages.map(decorate)}),...(session.upserts&&{upserts:session.upserts.map(decorate)})};
  },async submit({project,thread,text,submissionId},ctx,queue,attachment){
    await ctx.checkGrant();
    const key=JSON.stringify([ctx.actor,project,thread,submissionId]),digest=createHash('sha256').update(attachment ? 'file\0'+JSON.stringify([text,attachment.name,attachment.mimeType,attachment.sha256]) : text).digest('hex');
    const s=store(), prior=s.prepare('SELECT * FROM messages WHERE key=?').get(key);
    if(prior && (prior.digest!==digest || (!attachment && fileFor(prior.id))))throw Object.assign(Error('同一提交号已用于不同正文或附件'),{publicWorkError:true});
    if(prior?.state==='failed')throw Object.assign(Error('上次提交失败，请使用新的 submissionId 重试'),{publicWorkError:true});
    if(prior)return {threadId:thread,submissionId:prior.id,state:prior.state,...(attachment && {file:fileFor(prior.id)})};
    const id='muse-'+randomUUID();
    s.prepare('INSERT INTO messages VALUES(?,?,?,?,?)').run(key,thread,digest,id,'pending');
    try{
      const file=attachment && await attachment.upload();
      if(file){
        await ctx.checkGrant();
        s.prepare('INSERT INTO submitted_files VALUES(?,?,?,?,?)').run(id,project,file.id,attachment.sha256,attachment.size);
      }
      await queue.enqueue({threadId:thread,text,submissionId:id,stableDispatchId:id,...(file && {attachmentIds:[file.id],attachments:[file]})});
      s.prepare('UPDATE messages SET state=? WHERE key=?').run('accepted',key);
      return {threadId:thread,submissionId:id,state:'accepted',...(file && {file:file.id})};
    }catch(e){s.prepare('UPDATE messages SET state=? WHERE key=?').run('failed',key);throw e;}
  }};
}
