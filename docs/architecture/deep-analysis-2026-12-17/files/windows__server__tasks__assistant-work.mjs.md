# windows/server/tasks/assistant-work.mjs

- 行数：74
- 概括：导出 assistantRequestId、prepareAssistantTask、assistantTaskOperations、deliverAssistantResult

## 依赖

- `../execution/execution-policy.mjs`
- `../external-assistant/access.mjs`
- `./model-policy.mjs`
- `./task-startup.mjs`
- `./task-thread.mjs`
- `node:crypto`

## 导出

- `const assistantRequestId` = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
- `function prepareAssistantTask` (task, parent, { registry, bindings, projectIdentity, conversations }) {
- `function assistantTaskOperations` ({ kernel, modelProviders, registry }) {
- `function deliverAssistantResult` (events, task, attempts) {

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
