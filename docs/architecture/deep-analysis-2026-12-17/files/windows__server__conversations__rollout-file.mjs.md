# windows/server/conversations/rollout-file.mjs

- 行数：96
- 概括：导出 orderedRolloutFiles、latestRolloutFile、openRollout、readRolloutHead

## 依赖

- `node:fs/promises`
- `node:path`
- `node:util`
- `node:zlib`

## 导出

- `function orderedRolloutFiles` (files) {
- `function latestRolloutFile` (file, roots = new Map()) {
- `function openRollout` (file) {
- `function readRolloutHead` (file) {

## 内部/顶层函数

- `indexVolumes`

## 存储键/事件名

- `node:path`
- `node:util`
- `node:zlib`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
