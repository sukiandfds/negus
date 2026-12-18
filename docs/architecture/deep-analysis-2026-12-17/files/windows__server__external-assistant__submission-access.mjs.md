# windows/server/external-assistant/submission-access.mjs

- 行数：39
- 概括：导出 canSend、submissionAccess

## 依赖

- `./access.mjs`
- `./project-data.mjs`
- `node:crypto`
- `node:fs/promises`

## 导出

- `const canSend` = (target, projectId) => target && !target.archived && !target.nativeSubagent
- `function submissionAccess` (root, store, services) {

## 内部/顶层函数

- `verifiedBytes`

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
