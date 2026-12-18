# windows/server/external-assistant/desktop-tools.mjs

- 行数：92
- 概括：导出 registerDesktopTools

## 依赖

- `../desktop/currentTasks.mjs`
- `../desktop/layout.mjs`
- `./access.mjs`
- `./invoke.mjs`
- `./messages.mjs`
- `node:crypto`
- `zod`

## 导出

- `function registerDesktopTools` ({ deps, register, id, select, workError }) {

## 接口路径

- `/api/desktop/workspace`
- `/api/media/`
- `/api/session/goal`

## 存储键/事件名

- `node:crypto`

## 注册的 MCP 工具

- `workspace_current_tasks`
- `workspace_layout_get`
- `workspace_preference_get`
- `workspace_preference_set`
- `workspace_tile_message`
- `workspace_tile_set`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
