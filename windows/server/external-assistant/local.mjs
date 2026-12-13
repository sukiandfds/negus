import { lstat } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { maxMcpBytes } from '../media/attachment-limits.mjs';
import { localGrant } from './access.mjs';

// The private directory is the OS access boundary. No TCP request can select this identity.
export async function listenPrivateMcp(dir, socketName, makeServer, beforeListen) {
  if (!process.getuid) return;
  const info = await lstat(dir).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!info) return;
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) {
    throw Error('本机 MCP 目录应归当前用户所有，权限为 0700');
  }
  await beforeListen?.();
  const sockets = new Set();
  const listener = createServer(socket => {
    sockets.add(socket);
    const server = makeServer();
    const transport = new StdioServerTransport(socket, socket, { maxBufferSize: maxMcpBytes });
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
      sockets.delete(socket);
      void server.close();
    });
    server.connect(transport).catch(() => socket.destroy());
  });
  try {
    await new Promise((resolve,reject) => {
      listener.once('error', reject);
      listener.listen(path.join(dir, socketName), resolve);
    });
  } finally {
    listener.removeAllListeners('error');
  }
  listener.on('error', error => console.warn('[local MCP]', error.code));
  return () => {
    listener.close();
    for (const socket of sockets) socket.destroy();
  };
}

export async function listenLocalMcp(root, makeServer) {
  // The project MCP uses the local project's grant. Other private listeners
  // supply their own authorization and never inherit that grant.
  return listenPrivateMcp(path.join(root, 'runtime/local-mcp'), process.pid + '.sock', makeServer, () => localGrant(root));
}
