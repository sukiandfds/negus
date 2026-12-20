# scripts/negus-service-common.mjs

- 行数：158
- 概括：导出 root、sourceRoot、runtime、delay、alive、readJson

## 依赖

- `node:child_process`
- `node:crypto`
- `node:fs/promises`
- `node:net`
- `node:path`
- `node:url`
- `node:util`

## 导出

- `const root` = process.env.NEGUS_INSTALL_ROOT ? path.resolve(process.env.NEGUS_INSTALL_ROOT) : path.res
- `const sourceRoot` = process.env.NEGUS_SOURCE_ROOT
- `const runtime` = path.join(root, "runtime");
- `const delay` = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
- `const alive` = (pid, requireAccess = false) => {
- `const readJson` = async (file, fallback = null) => {
- `const writeJson` = async (file, data) => {
- `const serviceStateFile` = path.join(runtime, "negus-web-demo.json");
- `function serviceEndpoint` () {
- `const config` = async () => {
- `const http` = async (cfg, pathname, { method = "GET", key = "", origin, timeout = 5000 } = {}) => {
- `const portOpen` = (port) => new Promise((resolve) => {
- `const identity` = async (pid, needle, directory = root) => {
- `const maintenanceKey` = async () => {
- `const withLock` = async (name, task) => {
- `const run` = (program, args, options = {}) => new Promise((resolve, reject) => {
- `const spawnDetached` = async (script, args, logName, env = {}, nodeArgs = [], ipc = false) => {
- `const detached` = async (...args) => (await spawnDetached(...args)).pid;
- `const report` = async (name, data) => {

## 环境变量

- `NEGUS_DEVICE_NAME`
- `NEGUS_INSTALL_ROOT`
- `NEGUS_OBSERVER_PORT`
- `NEGUS_PORT`
- `NEGUS_PROJECT`
- `NEGUS_SOURCE_ROOT`
- `NEGUS_TOKEN`

## 存储键/事件名

- `node:crypto`
- `node:net`
- `node:os`
- `node:path`
- `node:url`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
