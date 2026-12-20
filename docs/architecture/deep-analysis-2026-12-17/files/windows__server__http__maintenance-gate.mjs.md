# windows/server/http/maintenance-gate.mjs

- 行数：119
- 概括：导出 serviceBlockers、createMaintenanceGate

## 依赖

- `./request-utils.mjs`
- `node:crypto`
- `node:fs`
- `node:path`

## 导出

- `function serviceBlockers` (services, auto) {
- `const createMaintenanceGate` = ({ projectRoot, tasks, execution, followUpQueue, isBusy, busyReasons = () => isBusy() ? 

## 接口路径

- `/api/maintenance`
- `/api/project`
- `/api/session/interrupt`
- `/api/session/status-panel`
- `/api/tasks/action`
- `/api/version`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
