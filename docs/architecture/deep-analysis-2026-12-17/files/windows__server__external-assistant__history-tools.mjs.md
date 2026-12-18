# windows/server/external-assistant/history-tools.mjs

- 行数：243
- 概括：导出 executeForward、registerHistoryTools

## 依赖

- `../../../ui-feishu/shared/features/conversations/model/providerSwitchText.js`
- `../../../ui-feishu/shared/features/execution/model/notices.js`
- `../conversation-forward/selection.mjs`
- `../conversations/content-preview.mjs`
- `../conversations/conversation-file.mjs`
- `../conversations/message-identity.mjs`
- `../group-chat/sharing.mjs`
- `../media/heartbeat-text.mjs`
- `../tasks/assistant-work.mjs`
- `./access.mjs`
- `./file-tools.mjs`
- `./invoke.mjs`
- `./project-data.mjs`
- `./room-transfer.mjs`
- `zod`

## 导出

- `function executeForward` (deps,plan) {
- `function registerHistoryTools` ({ deps, register, select, id, thread, protectedValues, workError }) {

## 内部/顶层函数

- `readHistory`
- `forward`

## 接口路径

- `/api/session`

## 注册的 MCP 工具

- `conversation_forward`
- `message_forward`
- `message_get`
- `message_link_file_read`
- `message_list`
- `message_markdown_get`
- `message_playback_get`
- `turn_outputs`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
