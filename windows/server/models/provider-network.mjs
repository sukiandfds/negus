import fs from 'node:fs';
import path from 'node:path';
import { Agent, ProxyAgent } from 'undici';
import { systemProxy } from '../connections/github-runtime.mjs';

const file = path.join(process.env.NEGUS_INSTALL_ROOT || process.cwd(),'runtime','provider-network.json');
const preferences = new Map(Object.entries(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {}));
const observed = new Map();
const direct = new Agent({autoSelectFamily:true,autoSelectFamilyAttemptTimeout:2500});
const agents = new Map();
export const homeProvider = home => path.basename(path.dirname(home || '')) || 'current';
export function proxyFor(id) {
  if (preferences.get(id) !== 'proxy') return '';
  const proxy = systemProxy() || process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy) throw Object.assign(new Error('请先开启系统 HTTPS 代理'),{statusCode:409});
  return proxy;
}
export function networkState(id,mode) {
  if(mode!==undefined) {
    if(!['direct','proxy'].includes(mode)) throw Object.assign(new Error('请选择直连或代理'),{statusCode:400});
    const next = new Map(preferences).set(id,mode);
    fs.writeFileSync(file+'.tmp',JSON.stringify(Object.fromEntries(next)),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
    preferences.set(id,mode);
    observed.delete(id);
  }
  return {mode:preferences.get(id)||'direct',last:observed.get(id)||null};
}
export function recordRoute(id,proxy,ok,source) {
  observed.set(id,{mode:proxy?'proxy':'direct',ok,source,at:Date.now()});
}
export async function providerFetch(id,fetchImpl,url,options,source) {
  const proxy=proxyFor(id);
  if(proxy&&!agents.has(proxy)) agents.set(proxy,new ProxyAgent(proxy));
  try {
    const result=await fetchImpl(url,{...options,dispatcher:proxy?agents.get(proxy):direct});
    recordRoute(id,proxy,result.ok,source);
    return result;
  } catch(error) {
    recordRoute(id,proxy,false,source);
    throw error;
  }
}
