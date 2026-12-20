# windows/server/external-assistant/room-tools.mjs

- 行数：140
- 概括：导出 registerRoomTools

## 依赖

- `../conversations/links.mjs`
- `../group-chat/sharing.mjs`
- `../media/attachment-limits.mjs`
- `../models/reasoning-efforts.mjs`
- `./access.mjs`
- `./project-data.mjs`
- `./room-transfer.mjs`
- `zod`

## 导出

- `function registerRoomTools` ({ deps, register, select, id, rooms, workError,

## 注册的 MCP 工具

- `room_list`
- `room_messages`
- `room_share_targets`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
