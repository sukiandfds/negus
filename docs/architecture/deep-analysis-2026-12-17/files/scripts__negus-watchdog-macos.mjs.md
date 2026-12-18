# scripts/negus-watchdog-macos.mjs

- 行数：87
- 概括：导出 intervalSeconds、createMacWatchdog、ensureWatchdog、main

## 依赖

- `./negus-service-common.mjs`
- `node:child_process`
- `node:fs/promises`
- `node:os`
- `node:path`
- `node:url`
- `node:util`

## 导出

- `const intervalSeconds` = 60;
- `const createMacWatchdog` = ({
- `const ensureWatchdog` = async () => {
- `const main` = async (args = process.argv.slice(2)) => {

## 存储键/事件名

- `node:os`
- `node:path`
- `node:url`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
