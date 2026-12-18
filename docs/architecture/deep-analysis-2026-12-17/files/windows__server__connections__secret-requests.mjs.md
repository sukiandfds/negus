# windows/server/connections/secret-requests.mjs

- 行数：7
- 概括：导出 slot、pending、requestSecret

## 依赖

- `../../../scripts/negus-service-common.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `function slot` (thread){if(!/^[\w-]{1,128}$/.test(thread))throw Error('会话编号无效');return path.join(runtime,
- `function pending` (thread){const r=await fs.readFile(slot(thread),'utf8').then(JSON.parse).catch(()=>null);r
- `function requestSecret` (thread,kind,label,instruction){if(!['google','resend'].includes(kind))throw Error('不支持的凭据

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
