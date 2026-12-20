# windows/server/models/model-execution-records.mjs

- 行数：184
- 概括：导出 modelFailure、finalModelError、messageAttachments、isModelOutput、hasModelOutput、createModelExecutionRecords

## 依赖

- `../conversations/content-blocks.mjs`
- `../conversations/message-identity.mjs`
- `node:fs`
- `node:path`
- `node:sqlite`

## 导出

- `function modelFailure` (error) {
- `const finalModelError` = (method, params) =>
- `function messageAttachments` (attachments) {
- `function isModelOutput` (item) {
- `function hasModelOutput` (method, params) {
- `function createModelExecutionRecords` (file) {
- `function withModelFailures` (session, records, { recent = false, switchModel } = {}) {

## 存储键/事件名

- `node:fs`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
