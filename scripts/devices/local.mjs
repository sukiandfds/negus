// Local development uses the same router and independent HTTP services as the Worker.
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import worker from './worker.mjs';
import { bindingName, devices } from './directory.mjs';

const services = {};
for (const id of devices.keys()) {
  const name = bindingName(id);
  const address = process.env[name + '_ORIGIN'];
  if (!address) continue;
  const origin = new URL(address);
  services[name] = {
    fetch(request, options) {
      const url = new URL(request.url);
      url.protocol = origin.protocol;
      url.host = origin.host;
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.delete('connection');
      headers.delete('transfer-encoding');
      headers.set('accept-encoding', 'identity');
      return fetch(url, {
        method: request.method, body: request.body, duplex: 'half', headers,
        signal: request.signal, redirect: request.redirect, ...options,
      });
    },
  };
}

const server = createServer(async (req, res) => {
  const stop = new AbortController();
  res.once('close', () => stop.abort());
  try {
    const request = new Request('http://' + req.headers.host + req.url, {
      method: req.method, headers: req.headers, signal: stop.signal,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Readable.toWeb(req), duplex: 'half',
    });
    const response = await worker.fetch(request, services);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch (error) {
    if (stop.signal.aborted) return;
    console.error(error.message);
    if (!res.headersSent) res.writeHead(502);
    res.end();
  }
});
server.listen(Number(process.env.NEGUS_GATEWAY_PORT || 0), '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + server.address().port + '/');
});
