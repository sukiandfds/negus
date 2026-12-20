# windows/server/ops-latency/incidents.mjs

- 行数：102
- 概括：导出 incidentSchema、turnSubject、incidentIndex

## 依赖

- `./timeline.mjs`

## 导出

- `const incidentSchema` = `
- `const turnSubject` = (thread,turn) => thread + '/' + turn;
- `function incidentIndex` (conn) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
