import { readJson, sendJson } from '../http/request-utils.mjs';

export function createDotRoutes(dot, ongoing) {
  return async (request, response, url) => {
    if (ongoing && url.pathname === '/api/dot/ongoing') {
      response.setHeader('Cache-Control', 'no-store');
      if (request.method === 'GET') {
        sendJson(response, await ongoing.list({}, { project: url.searchParams.get('project'), item: url.searchParams.get('item') }));
      } else if (request.method === 'POST') {
        const { operation, ...input } = await readJson(request, 320 * 1024) || {};
        if (operation === 'create') sendJson(response, await ongoing.create({}, input));
        else if (operation === 'control') sendJson(response, await ongoing.control({}, input));
        else sendJson(response, { error: '请选择交办或事项操作' }, 400);
      } else sendJson(response, { error: '请使用此入口支持的请求方式' }, 405);
      return true;
    }
    if (url.pathname !== '/api/dot/briefing' && url.pathname !== '/api/dot/follow') return false;
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET' && url.pathname === '/api/dot/briefing') {
      sendJson(response, await dot.briefing({}, { updatesOnly: url.searchParams.get('updates') === '1' }));
    } else if (request.method === 'POST' && url.pathname === '/api/dot/follow') {
      sendJson(response, await dot.follow({}, await readJson(request, 4096) || {}, 'user'));
    } else sendJson(response, { error: '请使用此入口支持的请求方式' }, 405);
    return true;
  };
}
