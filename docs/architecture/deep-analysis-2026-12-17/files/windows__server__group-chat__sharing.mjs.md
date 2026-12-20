# windows/server/group-chat/sharing.mjs

- 行数：78
- 概括：导出 groupService、postGroupMessage、shareTargets、shareMessage、forwardMessages

## 依赖

- `../conversation-forward/selection.mjs`
- `node:crypto`

## 导出

- `function groupService` (directory, room) {
- `function postGroupMessage` (room, service, { requestId, actor, assistant, text, replyTo, agentIds = [], attachments =
- `function shareTargets` (directory, room, agentId) {
- `function shareMessage` (source, target, { messageId, requestId, expectedText, actor }) {
- `function forwardMessages` (source, target, service, { messageIds, requestId, actor, assistant, expectedText }) {

## 内部/顶层函数

- `validateTransfer`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
