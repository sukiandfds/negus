import registry from './registry.json' with { type: 'json' };

export const bindingName = id => 'NEGUS_' + id.replaceAll('-', '_').toUpperCase();
export const devices = new Map();
const reserved = new Set(['api', 'events', 'mcp', 'html-view', 'assets', 'icons']);
for (const { id, name } of registry.devices) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || reserved.has(id) || devices.has(id) || !name.trim()) {
    throw Error('设备路径重复、保留或格式错误: ' + id);
  }
  devices.set(id, { id, name, href: '/' + id + '/' });
}
export const legacy = devices.get(registry.legacy);
if (!legacy) throw Error('旧链接的目标设备缺失');
export const hostname = registry.hostname;

export function selectDevice(id) {
  const device = devices.get(id);
  if (!device) throw Error('设备不存在: ' + id);
  return device;
}

// A direct tunnel serves exactly one local instance, even when the WAN is down.
export function localDirectory(origin, localId) {
  return { devices: Array.from(devices.values(), device => ({
    ...device, url: new URL(device.href, origin).href, online: device.id === localId,
  })) };
}

async function remoteDirectory(origin) {
  const response = await fetch(new URL('/.negus/devices', origin), {
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('设备列表读取失败 HTTP ' + response.status);
  return response.json();
}

export async function readDirectory(origin, id, localId) {
  const result = localId ? localDirectory(origin, localId) : await remoteDirectory(origin);
  if (!id) return result;
  const entry = result.devices.find(item => item.id === id);
  if (!entry) throw Error('设备不存在: ' + id);
  return entry;
}
