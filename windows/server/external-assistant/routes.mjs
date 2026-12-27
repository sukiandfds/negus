import { deviceHome } from '../conversations/links.mjs';
import { fileAccess } from './file-tools.mjs';
import { writeReceipts } from './receipts.mjs';
import path from 'node:path';
import { dispatchMcpHttp } from './mcp-http.mjs';
import { readJson, sendJson } from '../http/request-utils.mjs';
import { readJsonFile } from '../persistence/json-file.mjs';
import { externalAccess, denied, localIdentity } from './access.mjs';
import { projectEvents } from './project-events.mjs';
import { ownerSessions } from './owner.mjs';
import { approvalInbox } from './approvals.mjs';
import { projectData } from './project-data.mjs';
import { installCapabilityIndex } from '../conversations/capability-index.mjs';
import { externalTools } from './tools.mjs';

import { maxMcpBytes } from '../media/attachment-limits.mjs';

export function externalRoutes(deps) {
  const {projectRoot,directory}=deps;
  const access=externalAccess(projectRoot), events=deps.events||projectEvents(projectRoot,deps.usage), owners=ownerSessions(projectRoot,deps.ownerOptions);
  const shared={...deps,access,...fileAccess(deps,projectData(deps).records,[deps.workspaceToken].filter(Boolean))};
  const approvals=approvalInbox(events,shared), receipts=writeReceipts(projectRoot);
  shared.approvals=approvals;
  const messageLinkOrigins = async () => {
    const hostname = (await readJsonFile(path.join(projectRoot,'runtime','negus-tunnel.json'),{})).hostname;
    return [...(deps.messageLinkOrigins || []), ...(/^[a-z0-9.-]+$/i.test(hostname || '') ? [`https://${hostname}`] : [])];
  };
  const tools = options => externalTools({...shared, messageLinkOrigins, receipts, requestApproval: approvals.request, ...options});
  if (deps.employeeRuntime) installCapabilityIndex(tools);
  const state=async(actor)=>({owner:true,...await access.status(actor),directory:(await directory.list()).projects.map(({projectId,name})=>({projectId,name}))});
  return {
    requestApproval:approvals.request,
    listApprovals:approvals.list,
    runtimeServer: (authorize, runtimeOperations, secret, runLocal) => tools({ events, secret, runLocal, runtimeOperations, access: { ...access, identify: authorize } }),
    localServer: runLocal => tools({ events, runLocal, access: { ...access, identify: () => localIdentity(projectRoot) } }),
    async admin(req,res,url) {
      if(url.pathname!=='/api/external-assistant') return false;
      const owner=owners.check(req.headers.cookie);
      if(req.method==='GET') {
        if(!owner) sendJson(res,{owner:false});
        else if(url.searchParams.has('waiting')) {
          const p=(await directory.list()).projects.find(p=>p.projectId===url.searchParams.get('waiting'));
          if(!p)throw denied();
          sendJson(res,{items:[...projectData(deps).reviews(p),...await approvals.list(p.projectId)].filter(x=>x.state==='pending')});
        } else if(url.searchParams.has('project')) {
          const project=url.searchParams.get('project');
          const page=await events.list(project,url.searchParams.get('after'));
          sendJson(res,{...page,events:page.events.map(e=>({...e,...(e.tool==='message_submit'||e.tool==='task_create'?{work:deps.legacyTaskLedger?.forCall(project,e.callId)}:{})}))});
        }
        else sendJson(res,await state(url.searchParams.get('actor') || '00'));
        return true;
      }
      const host=req.headers.host;
      const local=/^(localhost|127\.0\.0\.1):\d+$/.test(host);
      const official=(await readJsonFile(path.join(projectRoot,'runtime','negus-tunnel.json'),{})).hostname;
      const origin=local?'http://'+host : official && official===host?'https://'+official:'';
      if(req.method!=='POST'||!origin||req.headers.origin!==origin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw denied();
      const b=await readJson(req,8192);
      if(b.action==='sendCode'){await owners.send(b.email);sendJson(res,{sent:true});return true;}
      if(b.action==='login'){
        const sid=await owners.verify(b.email,b.code);
        res.setHeader('Set-Cookie','negus_owner='+sid+'; Path='+(req.deviceBase || '')+'/api/external-assistant; HttpOnly; SameSite=Strict; Max-Age=900'+(local?'':'; Secure'));
        sendJson(res,await state());return true;
      }
      if(!owner) throw denied();
      if (['issue','revoke'].includes(b.action)) {
        await events.append('@access',{actor:'owner',tool:b.action,state:'started',objectId:b.actor || '00'});
      }
      if(b.action==='issue'){
        const {secret,...s}=await access.issue(b.revision,b.actor);
        sendJson(res,{...s,link:(official && /^[a-z0-9.-]+$/i.test(official)?'https://'+official:origin)+deviceHome()+'mcp/muse?access='+secret});
      } else if(b.action==='revoke') sendJson(res,await access.revoke(b.revision,b.actor));
      else if(b.action==='review'){
        const p=(await directory.list()).projects.find(p=>p.projectId===b.project);
        if(b.kind==='action' && p){sendJson(res,await approvals.decide(p.projectId,b.id,b.fingerprint,b.decision));return true;}
        const item=p && projectData(deps).reviews(p).find(x=>x.id===b.id && x.version===b.version && x.state==='pending');
        if(!item || !['approve','reject'].includes(b.decision))throw denied();
        await deps.artifacts.review(item.id,b.decision,'','owner');
        await events.append(p.projectId,{tool:'artifact_review',actor:'owner',state:b.decision==='approve'?'approved':'rejected',objectId:item.id});
        sendJson(res,{ok:true});
      } else throw denied();
      if (b.action !== 'review') await events.append('@access',{actor:'owner',tool:b.action,state:'completed',objectId:b.actor || '00'});
      return true;
    },
    async mcp(req,res,url) {
      res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
      // Machine endpoint never accepts a browser login, sets a cookie or forwards a URL.
      if(req.headers.origin) throw denied();
      const secret=url.searchParams.get('access')||String(req.headers.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
      const credential=await access.identify(secret);
      if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end();return;}
      const body=await readJson(req,maxMcpBytes);
      let logged=false;
      const trace={...events,append:(...args)=>{logged=true;return events.append(...args);}};
      const request = new AbortController();
      const disconnect = () => { if (!res.writableEnded) request.abort(); };
      res.once('close',disconnect);
      let result;
      try {
        if (res.destroyed) request.abort();
        result=await dispatchMcpHttp(tools({secret,events:trace,requestSignal:request.signal}),req.headers,body);
      } finally { res.off('close',disconnect); }
      if(!logged){
        // Protocol rejections and unknown tool names must also be visible; never
        // log caller-defined names, arguments or arbitrary RPC ids.
        const method=['initialize','notifications/initialized','ping','tools/list'].includes(body?.method)?body.method:'unregistered_or_invalid_request';
        const auditProject=body?.params?.arguments?.project || '@access';
        await events.append(auditProject,{actor:credential.actor,tool:method,state:method==='unregistered_or_invalid_request'||!result.ok?'denied':'completed'});
      }
      const current=await access.identify(secret);
      if(current.revision!==credential.revision)throw denied();
      res.writeHead(result.status,{'Content-Type':result.type||'application/json'});
      res.end(result.body);
    }
  };
}
