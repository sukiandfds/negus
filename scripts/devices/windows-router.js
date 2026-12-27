async function handle(request) {
  const url = new URL(request.url);
  const origin = {cf: {resolveOverride: 'negus-win-origin.negus.us.ci'}, redirect: 'manual'};
  if (url.pathname === '/.negus/devices') {
    const [original, windows] = await Promise.all([
      fetch(request),
      fetch(new URL('/windows/api/device', url), {...origin, signal: AbortSignal.timeout(5000)})
        .then(response => response.ok && response.json()).catch(() => false)
    ]);
    const data = await original.json();
    const device = data.devices.find(item => item.id === 'windows');
    if (device) device.online = windows?.id === 'windows' && Boolean(windows.startedAt);
    return Response.json(data, {headers: {'Cache-Control': 'no-store'}});
  }
  if (url.pathname === '/windows' || url.pathname.startsWith('/windows/')) {
    return fetch(request, origin);
  }
  return fetch(request);
}
addEventListener('fetch', event => event.respondWith(handle(event.request)));
