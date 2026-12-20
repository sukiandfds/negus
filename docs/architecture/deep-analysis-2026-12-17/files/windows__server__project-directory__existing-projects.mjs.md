# windows/server/project-directory/existing-projects.mjs

- 行数：135
- 概括：导出 existingProjects、combineConversations、withExistingConversations

## 依赖

- `../conversations/app-server-conversation-store.mjs`
- `../conversations/conversation-service.mjs`
- `../conversations/jsonl-conversation-store.mjs`
- `../conversations/local-thread-index.mjs`
- `../conversations/provider-conversation-store.mjs`
- `../execution/app-server-client.mjs`
- `../models/current-api-configuration.mjs`
- `../models/model-provider-service.mjs`
- `../status-panel/topics.mjs`
- `node:fs/promises`
- `node:os`
- `node:path`
- `node:url`

## 导出

- `function existingProjects` (currentRoot) {
- `function combineConversations` (current, previous, previousIds) {
- `function withExistingConversations` (current, options) {

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `node:os`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
