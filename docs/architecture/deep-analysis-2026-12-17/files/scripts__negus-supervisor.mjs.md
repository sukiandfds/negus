# scripts/negus-supervisor.mjs

- 行数：192
- 概括：导出 restartWithRecovery、prepareRelease、initializeManagedRelease、runReleaseJob、main

## 依赖

- `./negus-backend.mjs`
- `./negus-frontend-retention.mjs`
- `./negus-frontend.mjs`
- `./negus-releases.mjs`
- `./negus-reviewed-source.mjs`
- `./negus-service-common.mjs`
- `node:events`
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const restartWithRecovery` = async ({ stop, resume, ...options }) => {
- `const prepareRelease` = async (revision, fixed) => {
- `const initializeManagedRelease` = async () => {
- `const runReleaseJob` = async (job, { beforeStop, progress } = {}) => {
- `const main` = async (args = process.argv.slice(2)) => {

## 接口路径

- `/api/version`

## 存储键/事件名

- `node:events`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
