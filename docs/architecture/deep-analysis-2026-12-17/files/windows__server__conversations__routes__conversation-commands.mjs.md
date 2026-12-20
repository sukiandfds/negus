# windows/server/conversations/routes/conversation-commands.mjs

- 行数：190
- 概括：导出 createConversationCommands

## 依赖

- `../../external-assistant/messages.mjs`
- `../../http/request-utils.mjs`
- `../../models/provider-sessions.mjs`
- `../conversation-copy.mjs`

## 导出

- `function createConversationCommands` ({ projectRoot, museMessages, conversations, execution, publishThreadEvent,

## 接口路径

- `/api/session/`
- `/api/session/archive`
- `/api/session/copy`
- `/api/session/fork`
- `/api/session/name`
- `/api/session/provider-copy`
- `/api/session/revert`
- `/api/session/review`
- `/api/session/unarchive`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
