import { get } from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { denied } from './access.mjs';

const privateNetworks = new BlockList();
for (const [network,prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
  ['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],
  ['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3],
]) privateNetworks.addSubnet(network,prefix);

// Pin the public address to this connection. Redirects are returned as status
// only, never followed with host credentials or caller-supplied headers.
export async function publicSource({publicRef}) {
  const url=new URL(publicRef);
  if (url.protocol!=='https:' || url.port || url.username || url.password || url.search || isIP(url.hostname)
    || !url.hostname.includes('.') || url.hostname.endsWith('.local')) throw denied();
  const {address}=await lookup(url.hostname,{family:4});
  if (privateNetworks.check(address)) throw denied();
  const response=await new Promise((resolve,reject)=>{
    get(url,{agent:false,family:4,lookup:(_host,_options,done)=>done(null,address,4),
      signal:AbortSignal.timeout(15000)},resolve).on('error',reject);
  });
  const type=response.headers['content-type'] || '';
  if (!/^(text\/|application\/(json|xml))/i.test(type)) {
    response.destroy();
    throw denied();
  }
  const parts=[];
  let remaining=200000;
  for await (const chunk of response) {
    parts.push(chunk.subarray(0,remaining));
    remaining-=chunk.length;
    if (remaining<=0) break;
  }
  return {source:url.origin+url.pathname,status:response.statusCode,type,
    text:Buffer.concat(parts).toString('utf8'),truncated:remaining<=0};
}
