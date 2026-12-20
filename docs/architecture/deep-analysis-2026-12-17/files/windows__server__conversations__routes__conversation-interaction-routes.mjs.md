# windows/server/conversations/routes/conversation-interaction-routes.mjs

- 行数：187
- 概括：导出 createConversationInteractionRoutes

## 依赖

- `../../external-assistant/messages.mjs`
- `../../http/request-utils.mjs`
- `../../media/cos-attachments.mjs`
- `../conversation-input.mjs`

## 导出

- `const createConversationInteractionRoutes` = ({ execution, latency, media, followUpQueue, publishThreadEvent, authorizeAgentThread, s

## 接口路径

- `/api/session/goal`
- `/api/session/user-input`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
