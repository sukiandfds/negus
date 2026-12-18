# windows/server/external-assistant/model-tools.mjs

- 行数：82
- 概括：导出 providerModel、registerModelTools

## 依赖

- `../models/provider-sessions.mjs`
- `../models/reasoning-efforts.mjs`
- `../tasks/model-policy.mjs`
- `./access.mjs`
- `./invoke.mjs`
- `./project-data.mjs`
- `./submission-access.mjs`
- `zod`

## 导出

- `function providerModel` ({ model, modelProviderId }) {
- `function registerModelTools` ({ deps, register, select, id, workError, thread, conversations }) {

## 内部/顶层函数

- `modelSelectionResponse`

## 接口路径

- `/api/model-channels`
- `/api/session`
- `/api/session/model`

## 注册的 MCP 工具

- `channel_list`
- `conversation_create`
- `conversation_model_get`
- `conversation_model_set`
- `model_defaults_get`
- `model_list`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
