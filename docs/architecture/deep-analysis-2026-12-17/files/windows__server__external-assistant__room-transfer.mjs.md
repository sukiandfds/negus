# windows/server/external-assistant/room-transfer.mjs

- 行数：125
- 概括：导出 projectRoom、shareOrigin、transferTarget、transfer、executeRoomTransfer

## 依赖

- `../conversation-forward/selection.mjs`
- `../group-chat/sharing.mjs`
- `../tasks/assistant-work.mjs`
- `./access.mjs`
- `./messages.mjs`
- `./project-data.mjs`

## 导出

- `function projectRoom` (deps, projectId, id) {
- `function shareOrigin` (deps, a, p, projects) {
- `function transferTarget` (deps, projects, a) {
- `function transfer` (deps, operation, p, projects, params, ctx) {
- `function executeRoomTransfer` (deps, plan) {

## 内部/顶层函数

- `prepare`
- `deliver`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
