# windows/server/tasks/task-kernel.mjs

- 行数：542
- 概括：导出 pendingFollowup、createTaskKernel

## 依赖

- `../execution/protocol.mjs`
- `../persistence/json-file.mjs`
- `./task-recovery.mjs`
- `./task-tree.mjs`
- `node:crypto`

## 导出

- `const pendingFollowup` = input => input.requestId !== 'initial' && input.accepted && !input.cancelled && !input.t
- `function createTaskKernel` ({ stateFile, runtime, deliver, prepareTask, deferStart = false, validate = () => {},

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
