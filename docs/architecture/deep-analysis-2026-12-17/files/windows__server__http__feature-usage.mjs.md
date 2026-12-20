# windows/server/http/feature-usage.mjs

- 行数：179
- 概括：导出 isClientFeature、featureUsage

## 依赖

- `../plugins.mjs`
- `./request-utils.mjs`
- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 导出

- `const isClientFeature` = feature => clientActions.has(feature);
- `function featureUsage` (root) {

## 内部/顶层函数

- `featureFor`

## 接口路径

- `/api/agent-conversations/open`
- `/api/feature-use`
- `/api/uploads`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
