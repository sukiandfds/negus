# windows/server/execution/state.mjs

- 行数：139
- 概括：导出 itemKey、completedNotices、createExecutionState、canContinue

## 依赖

- `../persistence/json-file.mjs`
- `node:crypto`
- `node:fs`

## 导出

- `const itemKey` = (threadId, itemId) => `${threadId}:${itemId}`;
- `const completedNotices` = (status) => (status.notices || []).filter(notice =>
- `function createExecutionState` (stateFile) {
- `const canContinue` = (status, turnId) => status?.turnId === turnId && !status.active &&

## 存储键/事件名

- `node:crypto`
- `node:fs`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
