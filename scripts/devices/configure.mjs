import net from 'node:net';
import path from 'node:path';
import { runtime, readJson, serviceEndpoint, writeJson, delay, portOpen, root } from '../negus-service-common.mjs';
import { hostname, legacy, selectDevice } from './directory.mjs';

const file = path.join(runtime, 'negus-tunnel.json');
const planFile = path.join(runtime, 'device-plan.json');
const current = await readJson(file, {});
const [id, action, seconds] = process.argv.slice(2);
const device = selectDevice(id || current.deviceId);
if (current.deviceId && current.deviceId !== device.id) throw Error('安装目录已绑定 ' + current.deviceId);
if (current.hostname && current.hostname !== hostname) throw Error('已有其他公网域名: ' + current.hostname);

async function availablePort() {
  const socket = net.createServer();
  return new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const { port } = socket.address();
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function getJson(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response.json();
}

async function choosePort() {
  const { port, state } = await serviceEndpoint();
  if (!await portOpen(port)) return port;
  const local = await getJson('http://127.0.0.1:' + port + '/api/project').catch(() => null);
  if (local?.root === root) return port;
  if (process.env.NEGUS_PORT || state?.port || current.tunnelId) {
    throw Error('已配置端口 ' + port + ' 被占用。用 -Port 指定其他端口并同步更新 VPC 端口。');
  }
  return availablePort();
}

async function waitForDevice(origin) {
  const deadline = Date.now() + Number(seconds) * 1000;
  let detail;
  do {
    try {
      const state = await getJson(origin + 'api/device');
      if (state.id === device.id && state.startedAt) {
        console.log(device.name + ' 已就绪 ' + origin);
        return;
      }
      detail = '返回设备与本机配置不一致';
    } catch (error) {
      detail = error.cause?.code || error.message;
    }
    await delay(1000);
  } while (Date.now() < deadline);
  throw Error(origin + ' ' + detail + (action === '--public'
    ? '。本地服务已启动，请核对隧道、Worker 绑定及 VPC 端口。'
    : '。请核对计划任务、端口及运行日志。'));
}

if (action === '--prepare') {
  const port = await choosePort();
  await writeJson(planFile, { deviceId: device.id, port });
  console.log('Negus HTTP port: ' + port);
} else if (action === '--ready' || action === '--public') {
  const origin = action === '--public' ? 'https://' + hostname + device.href : 'http://127.0.0.1:' + current.port + '/';
  await waitForDevice(origin);
} else {
  if (action && action !== '--apply') throw Error('未知配置操作 ' + action);
  const plan = action && await readJson(planFile);
  if (action && plan?.deviceId !== device.id) throw Error('设备安装计划已变更，请重新运行安装程序');
  const port = plan?.port ?? (await serviceEndpoint()).port;
  await writeJson(file, { ...current, hostname, port, deviceId: device.id, legacy: device.id === legacy.id });
  console.log(`${device.name} · http://127.0.0.1:${port} → https://${hostname}${device.href}`);
}
