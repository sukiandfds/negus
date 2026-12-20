# scripts/negus-watchdog.mjs

- 行数：71
- 概括：导出 recoveryDecision、main

## 依赖

- `./negus-backend.mjs`
- `./negus-service-common.mjs`
- `node:child_process`
- `node:fs/promises`
- `node:path`
- `node:url`
- `node:util`

## 导出

- `const recoveryDecision` = ({ health, retryAfter = 0, now = Date.now() }) =>
- `const main` = async (args = process.argv.slice(2)) => {

## 接口路径

- `/api/project`

## 环境变量

- `NEGUS_CLOUDFLARED`

## 存储键/事件名

- `node:path`
- `node:url`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
