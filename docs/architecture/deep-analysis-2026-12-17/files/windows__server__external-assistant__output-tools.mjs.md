# windows/server/external-assistant/output-tools.mjs

- 行数：228
- 概括：导出 registerOutputTools、executeOutput

## 依赖

- `../image-generation/configured-image-client.mjs`
- `../image-generation/image-contract.mjs`
- `../image-generation/image-settings.mjs`
- `../image-generation/image-tool-inputs.mjs`
- `../media/attachment-limits.mjs`
- `./access.mjs`
- `./invoke.mjs`
- `./project-data.mjs`
- `image-size`
- `node:crypto`
- `node:fs/promises`
- `node:os`
- `node:path`
- `zod`

## 导出

- `function registerOutputTools` ({ deps, register, id, records, workError, resolveTask, rooms }) {
- `function executeOutput` (deps, { projectId, actor, params, operation, revision, target }) {

## 内部/顶层函数

- `reportHtml`
- `imageType`
- `saveImage`
- `prepareImages`
- `lynn`

## 接口路径

- `/api/apps/lynn/api/`

## 环境变量

- `NEGUS_FAST_IMAGE_MODEL`
- `NEGUS_IMAGE_PROVIDER_MODE`

## 存储键/事件名

- `16:9`
- `1:1`
- `3:4`
- `4:3`
- `9:16`
- `node:crypto`
- `node:os`
- `node:path`

## 注册的 MCP 工具

- `artifact_open`
- `list_image_models`
- `photo_job_get`
- `photo_job_list`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
