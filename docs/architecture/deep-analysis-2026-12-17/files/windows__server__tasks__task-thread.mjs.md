# windows/server/tasks/task-thread.mjs

- 行数：47
- 概括：导出 handoffConversationId、bindTaskThread、registerTaskThread、taskThreadOptions、taskConversationOptions

## 依赖

- `../conversations/conversation-prompt.mjs`
- `../execution/execution-policy.mjs`
- `node:crypto`

## 导出

- `const handoffConversationId` = (sourceId, requestId) =>
- `function bindTaskThread` (bindings, task, overrides = {}) {
- `function registerTaskThread` ({ task, threadId, actor, modelProviderId, cwd, providerForThread, registerSession, bindin
- `const taskThreadOptions` = (policy, developerInstructions, config, model) =>
- `function taskConversationOptions` ({ thread, task, binding, registry, tools, instructions, museMessages, backgroundConversat

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
