# windows/server/ops-latency/routes.mjs

- 行数：48
- 概括：导出 latencyRoutes、registerLatencyTools

## 依赖

- `../http/request-utils.mjs`
- `zod`

## 导出

- `function latencyRoutes` (ledger, registry) {
- `function registerLatencyTools` ({ deps, register, id, archived }) {

## 接口路径

- `/api/ops/latency`
- `/api/ops/latency/receipt`

## 注册的 MCP 工具

- `assistant_latency_list`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
