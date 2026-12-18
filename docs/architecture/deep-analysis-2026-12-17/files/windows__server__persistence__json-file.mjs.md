# windows/server/persistence/json-file.mjs

- 行数：62
- 概括：导出 cloneJson、readJsonFile、writeTextFileAtomic、writeJsonFileAtomic、createJsonWriter、createStateWriter

## 依赖

- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const cloneJson` = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
- `const readJsonFile` = async (file, fallback = null) => {
- `const writeTextFileAtomic` = async (file, payload, { mode, flush = false } = {}) => {
- `const writeJsonFileAtomic` = async (file, value, {
- `function createJsonWriter` (file, snapshot, options) {
- `function createStateWriter` (file, read, commit) {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
