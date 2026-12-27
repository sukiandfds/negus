import { devices } from './directory.mjs';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function selector() {
  const rows = Array.from(devices.values(), ({ id, name, href }) =>
    `<a href="${href}" id="${id}"><span>${escape(name)}</span><small>正在连接</small><b>›</b></a>`
  ).join('');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Negus · 选择设备</title>
<style>
:root{color-scheme:light dark;--bg:#f5f6f8;--panel:white;--text:#20232b;--muted:#687182;--accent:#366bd6}
@media(prefers-color-scheme:dark){:root{--bg:#141416;--panel:#202124;--text:#eeeef0;--muted:#a1a5af;--accent:#91b5ff}}
body{margin:0;background:var(--bg);color:var(--text);font:16px system-ui,sans-serif}
main{max-width:440px;margin:clamp(48px,18vh,180px) auto;padding:0 24px}
header{display:flex;align-items:center;gap:12px;font-size:21px;font-weight:600}
i{background:#465c7c;border-radius:11px;font:22px/42px system-ui;color:white;width:42px;text-align:center}
h1{font-size:15px;color:var(--muted);font-weight:500;margin:36px 0 14px}
a{display:flex;align-items:center;gap:16px;background:var(--panel);padding:18px 20px;border-radius:14px;margin-bottom:10px;color:inherit;text-decoration:none}
a:hover,a:focus-visible{outline:2px solid var(--accent)}
span{flex:1;overflow-wrap:anywhere;font-weight:550}
small,b{color:var(--muted)}b{font:24px system-ui}
small:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:currentColor;margin-right:7px}
.online:before{background:#34bd82}
</style></head><body><main><header><i>N</i>Negus</header>
<h1>选择设备</h1><nav aria-live="polite">${rows}</nav></main>
<script>
async function refresh() {
  try {
    const response = await fetch('/.negus/devices', {cache:'no-store'});
    const {devices} = await response.json();
    for (const device of devices) {
      const label = document.getElementById(device.id).querySelector('small');
      label.textContent = device.online ? '在线' : '离线';
      label.classList.toggle('online', device.online);
    }
  } catch {
    for (const label of document.querySelectorAll('small')) {
      label.classList.remove('online');
      label.textContent = '连接失败';
    }
  } finally {
    setTimeout(refresh, 15000);
  }
}
refresh();
</script></body></html>`;
}
