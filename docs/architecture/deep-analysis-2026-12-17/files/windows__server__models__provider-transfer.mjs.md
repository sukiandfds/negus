# windows/server/models/provider-transfer.mjs

- 行数：142
- 概括：导出 setTransferredProvider、removeTransferredThread、prepareResumeFile

## 依赖

- `../conversations/rollout-file.mjs`
- `@iarna/toml`
- `node:fs/promises`
- `node:path`
- `node:util`
- `node:zlib`

## 导出

- `function setTransferredProvider` (file, sourceFile, threadId, modelProvider, targetThreadId = threadId, settings = {}) {
- `function removeTransferredThread` (file, threadId) {
- `function prepareResumeFile` (home, info, ancestors = new Set(), { threadId = "" } = {}) {

## 存储键/事件名

- `node:path`
- `node:sqlite`
- `node:util`
- `node:zlib`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
