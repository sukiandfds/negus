import { createServer } from 'node:http';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { maxMcpBytes } from '../media/attachment-limits.mjs';
import { readJson, sendJson } from '../http/request-utils.mjs';
import { denied } from './access.mjs';
import { dispatchMcpHttp } from './mcp-http.mjs';

// One transport for Negus runtime sessions. The lease binds identity and scope
// on the server; neither tool arguments nor client connection metadata select them.
export async function listenRuntimeMcp(openServer) {
  const leases = new Map();
  const tokens = new Map();
  const listener = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/mcp' || req.headers.origin) throw denied();
      const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
      const lease = tokens.get(token);
      if (!lease) throw denied();
      const authorize = async () => {
        if (tokens.get(token) !== lease) throw denied();
        const scope = await lease.resolve();
        if (!scope) throw denied();
        const { actor, projects, nativeTools, threadIds, dotOrigin, dotAgent, pluginActor, taskId, upstream } = scope;
        const identity = { actor, projects, nativeTools, threadIds, dotOrigin, dotAgent, pluginActor, taskId, upstream };
        return { ...identity, id: lease.id, revision: JSON.stringify(identity), allProjects: false, runtime: true };
      };
      await authorize();
      const body = await readJson(req, maxMcpBytes);
      const reply = await dispatchMcpHttp(await openServer(authorize, lease.operations, token), req.headers, body);
      await authorize();
      res.writeHead(reply.status, { 'Content-Type': reply.type || 'application/json', 'Cache-Control': 'no-store' });
      res.end(reply.body);
    } catch (error) {
      sendJson(res, { error: error.statusCode === 403 ? '助手运行授权已失效' : 'Negus MCP 请求失败' }, error.statusCode || 500);
    }
  });
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  return {
    config(key, resolve, operations) {
      let lease = leases.get(key);
      if (!lease) {
        lease = { id: 'runtime:' + randomUUID(), token: randomBytes(32).toString('hex'), resolve, operations };
        leases.set(key, lease);
        tokens.set(lease.token, lease);
      } else {
        Object.assign(lease, { resolve, operations });
      }
      return { 'mcp_servers.negus': {
        url: 'http://127.0.0.1:' + listener.address().port + '/mcp',
        http_headers: { Authorization: 'Bearer ' + lease.token }, required: true, tool_timeout_sec: 900,
      } };
    },
    release(key) {
      const lease = leases.get(key);
      if (lease) tokens.delete(lease.token);
      leases.delete(key);
    },
    close() {
      leases.clear();
      tokens.clear();
      return new Promise(resolve => { listener.close(resolve); listener.closeIdleConnections?.(); });
    },
  };
}
