# windows/server/models/model-catalog.mjs

- 行数：117
- 概括：导出 neutralModelInstructions、sharedModelCatalogArguments、catalogDefaultEffort、catalogReasoningEfforts、verifiedContextWindow、neutralThreadInstructions

## 依赖

- `./reasoning-efforts.mjs`
- `@iarna/toml`
- `node:fs`
- `node:os`
- `node:path`
- `node:zlib`

## 导出

- `const neutralModelInstructions` = text => text?.replace(/^You are Codex, (?:an agent|a coding agent) based on GPT-[\w.-]+\
- `const sharedModelCatalogArguments` = () => {
- `function catalogDefaultEffort` (model) {
- `function catalogReasoningEfforts` (model) {
- `const verifiedContextWindow` = model => {
- `const neutralThreadInstructions` = async file => {
- `function requestWithNeutralIdentity` (method, params, send, cleaned = new Set()) {

## 内部/顶层函数

- `catalogEntry`

## 存储键/事件名

- `node:fs`
- `node:os`
- `node:path`
- `node:zlib`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
