# windows/server/group-chat/group-task-service.mjs

- 行数：411
- 概括：导出 createGroupTaskService

## 依赖

- `../conversations/attachment-input.mjs`
- `../conversations/conversation-prompt.mjs`
- `../conversations/message-identity.mjs`
- `../execution/execution-policy.mjs`
- `../execution/protocol.mjs`
- `../tasks/model-policy.mjs`
- `../tasks/native-task-runtime.mjs`
- `../tasks/task-followup.mjs`
- `../tasks/task-kernel.mjs`
- `../tasks/task-routes.mjs`
- `../tasks/task-startup.mjs`
- `../tasks/task-thread.mjs`
- `../tasks/task-tools.mjs`
- `./coordination.mjs`
- `./discussion-intake.mjs`
- `./discussion-prompt.mjs`
- `./group-followup-recovery.mjs`
- `./model-handoff.mjs`
- `node:path`

## 导出

- `function createGroupTaskService` ({ stateRoot, room, projectRoot, installationRoot = projectRoot, projectFor, employeeWorkR

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
