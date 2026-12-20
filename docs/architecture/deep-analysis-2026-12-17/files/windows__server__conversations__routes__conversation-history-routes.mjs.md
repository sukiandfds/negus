# windows/server/conversations/routes/conversation-history-routes.mjs

- 行数：181
- 概括：导出 searchConversations、createConversationHistoryRoutes

## 依赖

- `../../external-assistant/messages.mjs`
- `../../http/request-utils.mjs`
- `../../models/reasoning-efforts.mjs`
- `../conversation-file.mjs`
- `./conversation-commands.mjs`

## 导出

- `function searchConversations` ({ conversations, museMessages }, term, archived, signal) {
- `const createConversationHistoryRoutes` = options => {

## 接口路径

- `/api/session`
- `/api/session/file`
- `/api/sessions`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
