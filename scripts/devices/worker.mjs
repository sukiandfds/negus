import { bindingName, devices, legacy, localDirectory } from './directory.mjs';
import { selector } from './selector.mjs';

const uncached = { 'Cache-Control': 'no-store' };
const html = { ...uncached, 'Content-Type': 'text/html; charset=utf-8' };
const retireRootWorker = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({type:'window'})) {
    const url = new URL(client.url);
    if (url.pathname === '/' || url.pathname === '/index.html') await client.navigate(client.url);
  }
})()));`;

async function describe(device, env, origin) {
  const url = new URL(device.href, origin);
  const entry = { ...device, url: url.href };
  const service = env[bindingName(device.id)];
  try {
    const probe = new URL('/api/device', url);
    probe.protocol = 'http:';
    const response = await service.fetch(new Request(probe, { signal: AbortSignal.timeout(4000), redirect: 'manual', headers: { 'X-Negus-Device': device.id } }));
    const state = response.ok && await response.json();
    return { ...entry, online: Boolean(state.startedAt && state.id === device.id) };
  } catch {
    return { ...entry, online: false };
  }
}

async function forward(request, env, device, path, scoped) {
  const target = new URL(request.url);
  target.protocol = 'http:';
  target.pathname = path;
  const service = env[bindingName(device.id)];
  let response;
  try {
    const upstream = new Request(target, request);
    upstream.headers.set('X-Negus-Device', device.id);
    upstream.headers.set('X-Forwarded-Proto', new URL(request.url).protocol.slice(0, -1));
    response = await service.fetch(upstream, { redirect: 'manual' });
  } catch {
    if (request.headers.get('Accept')?.includes('text/html')) {
      return new Response('<meta charset="utf-8"><p>设备连接中断</p><a href="/">返回设备列表</a>',
        {status: 503, headers: html});
    }
    return Response.json({ error: '设备连接中断' }, { status: 503, headers: uncached });
  }
  if (!scoped || response.status === 101) return response;
  const headers = new Headers(response.headers);
  const location = headers.get('Location');
  if (location?.startsWith('/') && !location.startsWith('//')) {
    headers.set('Location', device.href + location.slice(1));
  }
  const cookies = headers.getSetCookie();
  if (cookies.length) {
    headers.delete('Set-Cookie');
    for (const cookie of cookies) {
      headers.append('Set-Cookie', cookie.replace(/;\s*Path=\//i, '; Path=' + device.href));
    }
  }
  if (!path.startsWith('/assets/')) headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function route(url, env, localId) {
  const { pathname } = url;
  if (pathname === '/.negus/devices') {
    if (localId) return Response.json(localDirectory(url.origin, localId), { headers: uncached });
    const rows = await Promise.all(Array.from(devices.values(), d => describe(d, env, url.origin)));
    return Response.json({ devices: rows }, { headers: uncached });
  }
  if (pathname === '/sw.js') {
    return new Response(retireRootWorker, { headers: { ...uncached, 'Content-Type': 'text/javascript' } });
  }
  if (/^\/(?:group\.html|employee\.html|(?:progress|project-management)(?:\.html|\/)?)$/.test(pathname)) {
    url.pathname = legacy.href + pathname.slice(1);
    return Response.redirect(url.href, 307);
  }
  if (pathname === '/' || pathname === '/index.html') {
    if (!url.search) return new Response(selector(), { headers: html });
    url.pathname = legacy.href;
    return Response.redirect(url.href, 307);
  }
  const id = pathname.split('/')[1];
  const device = devices.get(id);
  if (!device) {
    // Keep existing deep links, installed clients and non-browser integrations on the original device.
    if (/^\/(api\/|integrations\/|events$|mcp\/|assets\/|icons\/|html-view\/|manifest\.webmanifest$|version\.json$)/.test(pathname)) {
      return { device: legacy, path: pathname, scoped: false };
    }
    return new Response('设备不存在', { status: 404, headers: uncached });
  }
  if (pathname === '/' + id) {
    url.pathname = device.href;
    return Response.redirect(url.href, 307);
  }
  return { device, path: pathname.slice(device.href.length - 1), scoped: true };
}

export default {
  async fetch(request, env) {
    const target = await route(new URL(request.url), env);
    if (target instanceof Response) return target;
    return forward(request, env, target.device, target.path, target.scoped);
  },
};
