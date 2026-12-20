# windows/tests/desktop-workspace.browser.mjs

- 行数：114
- 概括：Isolated UI smoke test: serve the built app from an existing local service. All API calls are fixtures, so this test cannot create sessions or send model reques

## 文件说明

Isolated UI smoke test: serve the built app from an existing local service. All API calls are fixtures, so this test cannot create sessions or send model requests. NEGUS_PLAYWRIGHT_MODULE must point to an already-installed playwright/index.mjs.

## 依赖

- `../server/desktop-automations.mjs`
- `node:assert/strict`
- `node:url`

## 接口路径

- `/api/desktop/automations`
- `/api/execution-status`
- `/api/project`
- `/api/project-directory`
- `/api/session`
- `/api/session/goal`
- `/api/session/message`
- `/api/sessions`

## 环境变量

- `NEGUS_PLAYWRIGHT_MODULE`

## 存储键/事件名

- `negus:desktop-workspace:v1`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
