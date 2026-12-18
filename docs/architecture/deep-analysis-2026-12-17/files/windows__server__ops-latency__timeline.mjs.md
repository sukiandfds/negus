# windows/server/ops-latency/timeline.mjs

- 行数：135
- 概括：导出 stages、presenceStages、summarizeLatency

## 导出

- `const stages` = new Set([
- `const presenceStages` = new Set(['background','foreground','client_left','connected','disconnected']);
- `function summarizeLatency` (row, events, now, presence = events.filter(e=>presenceStages.has(e.stage))) {

## 内部/顶层函数

- `visibleWait`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
