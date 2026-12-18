# windows/server/external-assistant/approval-tools.mjs

- 行数：158
- 概括：导出 versionFor、executeApproved、registerApprovals

## 依赖

- `../models/model-channels.mjs`
- `./access.mjs`
- `./history-tools.mjs`
- `./invoke.mjs`
- `./output-tools.mjs`
- `./project-data.mjs`
- `./room-transfer.mjs`
- `node:crypto`
- `zod`

## 导出

- `function versionFor` (deps,p,operation,params) {
- `function executeApproved` (deps,plan) {
- `function registerApprovals` ({deps,register,thread,id,workError}) {

## 内部/顶层函数

- `checkRemoval`

## 接口路径

- `/api/model-channels`
- `/api/session/`
- `/api/session/goal`
- `/api/session/queue`
- `/api/settings/image-generation`

## 存储键/事件名

- `node:crypto`

## 注册的 MCP 工具

- `owner_action_request`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
