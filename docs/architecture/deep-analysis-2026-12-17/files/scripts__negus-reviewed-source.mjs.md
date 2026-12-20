# scripts/negus-reviewed-source.mjs

- 行数：124
- 概括：Only a manifest bound to the live build and backend may describe the running sources.

## 文件说明

Only a manifest bound to the live build and backend may describe the running sources.

## 依赖

- `./negus-service-common.mjs`
- `node:child_process`
- `node:crypto`
- `node:fs`
- `node:fs/promises`
- `node:path`
- `node:util`

## 导出

- `function sourceInventory` (copyTo) {
- `function runningSource` () {
- `const sourceVersion` =(baseline,source)=>hash([baseline,source.head,source.files]);
- `function reviewedScope` (copyTo) {
- `function withSourceSnapshot` (build, review, deferCleanup = false) {
- `function withReviewedSource` (version, build) {
- `function copyInstalledModules` (from, to) {

## 内部/顶层函数

- `installSources`
- `copyDependencies`

## 接口路径

- `/api/maintenance`
- `/api/version`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
