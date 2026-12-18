# windows/server/conversations/routes/conversation-message-routes.mjs

- 行数：240
- 概括：导出 createConversationMessageRoutes

## 依赖

- `../../http/request-fingerprint.mjs`
- `../../http/request-utils.mjs`
- `../../media/cos-attachments.mjs`
- `../../ops-latency/clock.mjs`
- `../conversation-input.mjs`
- `../message-identity.mjs`
- `../submission-model-settings.mjs`
- `../submission-recovery.mjs`
- `node:crypto`

## 导出

- `const createConversationMessageRoutes` = (context) => {

## 接口路径

- `/api/session/interrupt`
- `/api/session/message`
- `/api/session/submission`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
