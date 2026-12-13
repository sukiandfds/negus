import { connect } from 'node:net';

const socket = connect(process.argv[2]);
socket.on('error', () => {
  console.error('本机 Negus 插件连接已断开。');
  process.exitCode = 1;
});
socket.on('close', () => process.stdin.destroy());
process.stdin.pipe(socket);
socket.pipe(process.stdout);
