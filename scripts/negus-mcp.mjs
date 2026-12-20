import { connect } from 'node:net';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { maxMcpBytes } from '../windows/server/media/attachment-limits.mjs';

// Keep the client's stdio session open across a Negus restart. Only the
// protocol handshake is repeatable. A lost business response needs its receipt.
const runtime = path.resolve(import.meta.dirname, '../runtime');
const client = new StdioServerTransport(process.stdin,process.stdout,{maxBufferSize:maxMcpBytes});
let current, initialize, initialized;
const respond = message => client.send(message).catch(() => process.stdin.destroy());
const unavailable = id => respond({jsonrpc:'2.0',id,error:{
  code:-32000,message:'本机 Negus 连接中断。请在服务就绪后查询原调用结果。',
}});

async function open() {
  const {pid} = JSON.parse(await readFile(path.join(runtime,'negus-web-demo.json'),'utf8'));
  if (!Number.isSafeInteger(pid) || pid < 2) throw Error('请先启动本机 Negus');
  const socket = connect(path.join(runtime,'local-mcp',pid+'.sock'));
  await once(socket,'connect');
  const peer = new StdioServerTransport(socket,socket,{maxBufferSize:maxMcpBytes});
  const pending = new Set();
  const session = {socket,peer,pending};
  current = session;
  socket.on('error',() => socket.destroy());
  socket.once('close',() => {
    if (current === session) current = undefined;
    void peer.close();
    for (const id of pending) unavailable(id);
    pending.clear();
  });
  peer.onerror = () => socket.destroy();
  peer.onmessage = message => {
    if (!message.method) pending.delete(message.id);
    respond(message);
  };
  await peer.start();
  if (initialize && initialized) {
    const forward = peer.onmessage;
    try {
      const ready = new Promise((resolve,reject) => {
        socket.once('close',reject);
        peer.onmessage = reply => {
          if (reply.id !== initialize.id || reply.method) return forward(reply);
          if (reply.error) reject(reply.error);
          else resolve();
        };
      });
      await Promise.all([peer.send(initialize),ready]);
      peer.onmessage = forward;
      await peer.send(initialized);
    } catch (error) {
      socket.destroy();
      throw error;
    }
  }
  return session;
}

let sending = Promise.resolve();
client.onmessage = message => {
  sending = sending.then(async () => {
    const session = current && !current.socket.destroyed ? current : await open();
    if (message.method === 'initialize') initialize = message;
    if (message.method === 'notifications/initialized') initialized = message;
    if (message.method && message.id != null) session.pending.add(message.id);
    try { await session.peer.send(message); }
    catch { session.socket.destroy(); }
  }).catch(() => {
    if (message.method && message.id != null) unavailable(message.id);
  });
};
process.stdin.once('end',() => sending.finally(() => current?.socket.destroy()));
await client.start();
