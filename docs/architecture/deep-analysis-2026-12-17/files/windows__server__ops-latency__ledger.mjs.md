# windows/server/ops-latency/ledger.mjs

- 行数：322
- 概括：导出 createLatencyLedger

## 依赖

- `./clock.mjs`
- `./incidents.mjs`
- `./timeline.mjs`
- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 导出

- `function createLatencyLedger` ({ root, now = latencyNow, enabled = true, capacity = 4096, onIncidentChange = () => {} } 

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
