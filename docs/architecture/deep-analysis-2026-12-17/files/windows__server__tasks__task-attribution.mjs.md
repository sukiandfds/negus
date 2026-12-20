# windows/server/tasks/task-attribution.mjs

- 行数：129
- 概括：导出 readAttributedSession、createTaskAttribution

## 依赖

- `../conversations/conversation-service.mjs`
- `../conversations/jsonl-conversation-store.mjs`
- `../conversations/message-identity.mjs`
- `../conversations/native-subagent-source.mjs`
- `node:crypto`

## 导出

- `function readAttributedSession` (conversations, tasks, threadId, source, page, kind) {
- `function createTaskAttribution` ({ conversations, registry, bindings, tasksForThread, original }) {

## 存储键/事件名

- `native-subagent:unknown`
- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
