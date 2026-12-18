# scripts/negus-frontend.mjs

- 行数：174
- 概括：导出 validateBuild、publishBuild、buildFrontend、runFrontendRelease、main

## 依赖

- `./negus-frontend-retention.mjs`
- `./negus-reviewed-source.mjs`
- `./negus-service-common.mjs`
- `node:crypto`
- `node:events`
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const validateBuild` = async (directory) => {
- `const publishBuild` = async (source, destination) => {
- `function buildFrontend` (inputRoot, destination) {
- `const runFrontendRelease` = async (cfg, action, beforePublish = async () => {}, inputRoot = sourceRoot, source, onRo
- `const main` = async (args = process.argv.slice(2)) => {

## 接口路径

- `/api/version`

## 环境变量

- `NEGUS_FRONTEND_JOB`

## 存储键/事件名

- `node:crypto`
- `node:events`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
