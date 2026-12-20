# windows/server/media/cos-attachments.mjs

- 行数：87
- 概括：导出 loadCosAttachments、createCosAttachments、resolveIncoming

## 依赖

- `./attachment-limits.mjs`
- `node:crypto`
- `node:fs`
- `node:os`
- `node:path`

## 导出

- `function loadCosAttachments` () {
- `function createCosAttachments` ({ bucket, region, origin, secretId, secretKey }) {
- `function resolveIncoming` (media, ids) {

## 接口路径

- `/api/media/`

## 环境变量

- `NEGUS_COS_CONFIG`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
