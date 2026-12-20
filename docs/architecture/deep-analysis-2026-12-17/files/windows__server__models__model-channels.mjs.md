# windows/server/models/model-channels.mjs

- 行数：193
- 概括：导出 saveModelDefaults、channelProtection、createModelChannelRoutes

## 依赖

- `../http/request-utils.mjs`
- `./model-defaults-store.mjs`
- `./provider-model-catalog.mjs`
- `./provider-probe.mjs`
- `node:crypto`
- `node:path`

## 导出

- `function saveModelDefaults` (modelProviders, defaults, body, selectionOnly = true) {
- `function channelProtection` (entry, modelProviders) {
- `const createModelChannelRoutes` = ({ modelProviders, fushengUsage, projectRoot, fetchImpl = fetch,

## 接口路径

- `/api/fusheng/models/check`
- `/api/model-channels`
- `/api/model-channels/catalog`
- `/api/model-defaults`
- `/api/model-defaults/selection`

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
