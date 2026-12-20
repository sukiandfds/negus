# windows/server/models/shared-config-database.mjs

- 行数：122
- 概括：导出 versionOf、readSharedSettings、operateSharedDatabase

## 依赖

- `@iarna/toml`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const versionOf` = row => row && createHash("sha256").update(JSON.stringify(row)).digest("hex");
- `const readSharedSettings` = row => {
- `const operateSharedDatabase` = async (database, request) => {

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
