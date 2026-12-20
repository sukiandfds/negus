# windows/server/tasks/model-policy.mjs

- 行数：248
- 概括：导出 TASK_ROUTING_CONFIG_FILE、loadTaskRoutingPolicy、modelDefaultsFromRoute、selectTaskRoute、requestedBackgroundRoute、employeeTaskRoute

## 依赖

- `../execution/protocol.mjs`
- `../models/model-defaults-store.mjs`
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const TASK_ROUTING_CONFIG_FILE` = path.join(installRoot, 'runtime', 'model-routing.json');
- `const loadTaskRoutingPolicy` = async ({ file = process.env.NEGUS_INSTALL_ROOT ? path.join(process.env.NEGUS_INSTALL_ROO
- `const modelDefaultsFromRoute` = route => ({
- `const selectTaskRoute` = async (providers, request = {}, {
- `const requestedBackgroundRoute` = async (providers, request, tasks = [], policy = null) =>
- `const employeeTaskRoute` = async (providers, employee, tasks = [], policy = null) => {
- `const backgroundTaskRoute` = async (providers, policy = null) => {
- `function routeForTask` (providers, employee, input, tasks) {

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
