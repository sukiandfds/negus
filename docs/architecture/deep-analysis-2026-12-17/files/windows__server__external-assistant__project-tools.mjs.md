# windows/server/external-assistant/project-tools.mjs

- 行数：84
- 概括：导出 registerProjectTools

## 依赖

- `../project-entries/scope.mjs`
- `../project-management/page-drafts.mjs`
- `../project-management/store.mjs`
- `../project-progress/store.mjs`
- `../project-status/routes.mjs`
- `./access.mjs`
- `zod`

## 导出

- `function registerProjectTools` ({ deps, register, select, id, rooms }) {

## 注册的 MCP 工具

- `project_activity`
- `project_draft_create`
- `project_drafts`
- `project_entries`
- `project_entry_get`
- `project_memory_get`
- `project_panel_open`
- `project_progress`
- `project_status`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
