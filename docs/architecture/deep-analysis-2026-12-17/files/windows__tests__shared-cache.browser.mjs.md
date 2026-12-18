# windows/tests/shared-cache.browser.mjs

- 行数：138
- 概括：Isolated built-UI test. All requests are fulfilled locally; no live APIs.

## 文件说明

Isolated built-UI test. All requests are fulfilled locally; no live APIs.

## 依赖

- `node:assert/strict`
- `node:fs/promises`
- `node:path`
- `node:url`

## 接口路径

- `/api/desktop/automations`
- `/api/execution-status`
- `/api/group/rooms`
- `/api/group/snapshot`
- `/api/model-channels`
- `/api/models`
- `/api/project`
- `/api/project-directory`
- `/api/session`
- `/api/sessions`

## 环境变量

- `NEGUS_PLAYWRIGHT_MODULE`

## 存储键/事件名

- `negus:desktop-automations:v1`
- `negus:desktop-thread:v1:`
- `negus:desktop-workspace:v1`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
