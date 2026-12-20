# windows/server/employees/events.mjs

- 行数：271
- 概括：导出 idleStatus、isWaiting、employeeEvents

## 依赖

- `../conversations/content-blocks.mjs`
- `../execution/early-events.mjs`
- `../execution/protocol.mjs`
- `../models/model-execution-records.mjs`
- `../models/model-provider-config.mjs`
- `../status-panel/topics.mjs`
- `./employee-model.mjs`
- `./sessions.mjs`

## 导出

- `const idleStatus` = (updatedAt = null) => ({
- `const isWaiting` = phase => phase === "waitingOnApproval" || phase === "waitingOnUserInput";
- `function employeeEvents` ({

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
