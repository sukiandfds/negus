# windows/tests/thread-goal.http-browser.mjs

- 行数：120
- 概括：Full Negus server + native EventSource + real Codex, isolated project state.

## 文件说明

Full Negus server + native EventSource + real Codex, isolated project state.

## 依赖

- `node:assert/strict`
- `node:child_process`
- `node:crypto`
- `node:fs/promises`
- `node:net`
- `node:os`
- `node:path`
- `node:url`

## 接口路径

- `/api/employee/open`
- `/api/execution-status`
- `/api/project`
- `/api/session`
- `/api/session/archive`
- `/api/session/goal`
- `/api/session/message`
- `/api/session/model`

## 环境变量

- `NEGUS_GOAL_EMPLOYEE_TEST`
- `NEGUS_GOAL_PROVIDER_TEST`
- `NEGUS_GOAL_TEST_ORIGIN`
- `NEGUS_GOAL_TEST_TOKEN`
- `NEGUS_PLAYWRIGHT_MODULE`

## 存储键/事件名

- `node:crypto`
- `node:net`
- `node:os`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
