import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './worker.mjs' with { type: 'cf-worker' };
import { bindingName, devices, hostname, legacy } from './directory.mjs';

const env: Record<string, ReturnType<typeof bindings.vpcService>> = {};
for (const device of devices.keys()) {
  const name = bindingName(device);
  const id = process.env[name + '_SERVICE_ID'];
  if (!id && device !== legacy.id) continue;
  if (!id) throw Error('缺少 VPC Service ID: ' + name + '_SERVICE_ID');
  env[name] = bindings.vpcService({ id });
}

export default defineConfig({
  worker: {
    name: 'negus-devices',
    compatibilityDate: '2026-12-25',
    entrypoint,
    workersDev: false,
    triggers: [triggers.fetch({ pattern: hostname + '/*' })],
    env,
  },
});
