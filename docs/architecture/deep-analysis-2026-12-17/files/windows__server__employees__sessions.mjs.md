# windows/server/employees/sessions.mjs

- 行数：211
- 概括：导出 publicMessage、activeSegment、employeeSessions

## 依赖

- `../conversations/codex-thread-history.mjs`
- `../conversations/conversation-provider-handoff.mjs`
- `../models/model-execution-records.mjs`
- `../models/model-provider-config.mjs`
- `../models/provider-sessions.mjs`
- `./employee-model.mjs`

## 导出

- `const publicMessage` = ({ id, role, text, blocks, turnId, itemId, createdAt }) => ({
- `const activeSegment` = employee => ({ threadId: nativeThreadId(employee), providerId: routeForEmployee(employee
- `function employeeSessions` ({

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
