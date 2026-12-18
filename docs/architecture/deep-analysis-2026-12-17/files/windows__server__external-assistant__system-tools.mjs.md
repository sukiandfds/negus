# windows/server/external-assistant/system-tools.mjs

- 行数：201
- 概括：导出 registerSystemTools

## 依赖

- `../../../ui-feishu/shared/features/intelligence-efficiency/data/intelligenceEfficiencyApi.mjs`
- `../computer-control/computer-tools.mjs`
- `../computer-control/runtime.mjs`
- `../models/model-channels.mjs`
- `../models/reasoning-efforts.mjs`
- `../persistence/json-file.mjs`
- `./invoke.mjs`
- `./model-tools.mjs`
- `./public-source.mjs`
- `node:child_process`
- `node:fs`
- `node:path`
- `node:util`
- `zod`

## 导出

- `function registerSystemTools` ({ deps, register, id, select, workError }) {

## 内部/顶层函数

- `diagnostics`

## 接口路径

- `/api/codex/`
- `/api/model-channels`
- `/api/settings/image-generation`

## 存储键/事件名

- `node:fs`
- `node:path`
- `node:util`

## 注册的 MCP 工具

- `diagnostics_list`
- `events_read`
- `model_benchmark_list`
- `public_source_read`
- `repository_get`
- `system_status`
- `thread_residency`
- `usage_credentials_status`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
