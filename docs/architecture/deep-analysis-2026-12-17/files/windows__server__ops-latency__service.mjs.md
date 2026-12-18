# windows/server/ops-latency/service.mjs

- 行数：100
- 概括：导出 createLatencyService

## 依赖

- `./clock.mjs`
- `node:crypto`
- `node:worker_threads`

## 导出

- `function createLatencyService` ({root, capacity = 4096, onIncidentChange = () => {}}) {

## 存储键/事件名

- `node:crypto`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
