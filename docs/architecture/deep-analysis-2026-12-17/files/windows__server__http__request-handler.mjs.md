# windows/server/http/request-handler.mjs

- 行数：180
- 概括：导出 createRequestHandler

## 依赖

- `../agent-sharing/routes.mjs`
- `../app-update/routes.mjs`
- `../artifacts/routes.mjs`
- `../connections/cloudflare.mjs`
- `../connections/routes.mjs`
- `../connections/secret-input.mjs`
- `../conversation-forward/routes.mjs`
- `../conversations/links.mjs`
- `../conversations/routes/conversation-routes.mjs`
- `../desktop/desktop-automations.mjs`
- `../desktop/workspace.mjs`
- `../employee-growth/routes.mjs`
- `../employees/employee-routes.mjs`
- `../external-assistant/legacy-task-ledger.mjs`
- `../external-assistant/project-events.mjs`
- `../external-assistant/routes.mjs`
- `../follow-up-queue/routes.mjs`
- `../group-chat/routes.mjs`
- `../image-generation/lynn-workbench-routes.mjs`
- `../image-generation/routes.mjs`
- `../media/routes.mjs`
- `../models/model-channels.mjs`
- `../models/model-defaults-store.mjs`
- `../ops-latency/routes.mjs`
- `../project-directory/routes.mjs`
- `../project-management/routes.mjs`
- `../project-progress/routes.mjs`
- `../project-status/routes.mjs`
- `../status-panel/resources.mjs`
- `../tasks/task-routes.mjs`
- `../usage-monitor/routes.mjs`
- `./access-control.mjs`
- `./feature-usage.mjs`
- `./maintenance-gate.mjs`
- `./request-utils.mjs`
- `./system-routes.mjs`
- `node:path`

## 导出

- `const createRequestHandler` = ({

## 接口路径

- `/api/desktop/automations`
- `/api/thread-residency`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
