# windows/server/execution/early-events.mjs

- 行数：58
- 概括：导出 turnIdFromMessage、clearEarlyEvents、bufferEarlyEvent、replayEarlyEvents

## 依赖

- `../models/model-execution-records.mjs`
- `./protocol.mjs`

## 导出

- `function turnIdFromMessage` (message) {
- `function clearEarlyEvents` (submission) {
- `function bufferEarlyEvent` (submission, status, threadId, message) {
- `function replayEarlyEvents` (submission, turnId, handle) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
