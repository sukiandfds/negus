# windows/server/external-assistant/conversation-tools.mjs

- 行数：227
- 概括：导出 registerConversationTools

## 依赖

- `../conversations/content-preview.mjs`
- `../conversations/routes/conversation-history-routes.mjs`
- `../media/attachment-limits.mjs`
- `../models/reasoning-efforts.mjs`
- `../project-directory/conversation-order.mjs`
- `../project-directory/routes.mjs`
- `./access.mjs`
- `./approval-tools.mjs`
- `./file-tools.mjs`
- `./invoke.mjs`
- `./messages.mjs`
- `./project-data.mjs`
- `zod`

## 导出

- `function registerConversationTools` ({ deps, register, thread, select, id, workError, rooms, threadFields, ownedTasks, archive

## 接口路径

- `/api/session/`
- `/api/session/copy`
- `/api/session/interrupt`
- `/api/session/queue`
- `/api/session/status-panel`
- `/api/session/submission`
- `/api/session/user-input`

## 注册的 MCP 工具

- `activity_list`
- `context_get`
- `conversation_copy`
- `conversation_details`
- `conversation_list`
- `conversation_search`
- `conversation_summarize`
- `employee_message`
- `execution_get`
- `forward_targets`
- `goal_get`
- `message_submit`
- `question_answer`
- `question_get`
- `queue_add`
- `queue_list`
- `submission_get`
- `topic_get`
- `topic_list`
- `turn_interrupt`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
