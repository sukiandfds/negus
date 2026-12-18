# windows/tests/model-workflow.fixture.mjs

- 行数：257
- 概括：导出 vip、migrationTargets、modelWorkflow

## 依赖

- `../server/conversations/app-server-conversation-store.mjs`
- `../server/conversations/jsonl-conversation-store.mjs`
- `../server/conversations/provider-conversation-store.mjs`
- `../server/conversations/routes/conversation-routes.mjs`
- `../server/conversations/submission-store.mjs`
- `../server/employees/agent-conversation-store.mjs`
- `../server/employees/employee-runtime-service.mjs`
- `../server/execution/execution-tracker.mjs`
- `../server/external-assistant/access.mjs`
- `../server/external-assistant/messages.mjs`
- `../server/external-assistant/routes.mjs`
- `../server/follow-up-queue/follow-up-queue-service.mjs`
- `../server/follow-up-queue/queue-conversations.mjs`
- `../server/follow-up-queue/routes.mjs`
- `../server/http/request-utils.mjs`
- `../server/http/system-routes.mjs`
- `../server/models/model-defaults-store.mjs`
- `../server/models/model-provider-service.mjs`
- `../server/project-directory/employee-project-registry.mjs`
- `../server/status-panel/topics.mjs`
- `./fixtures/mcp-call.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:http`
- `node:os`
- `node:path`

## 导出

- `const vip` = 'ccswitch_vip-1790618576587';
- `const migrationTargets` = [
- `function modelWorkflow` (t, serve = () => false, configureProviders, { firstEmployeeSend = false } = {}) {

## 接口路径

- `/api/media/fixture-file`

## 存储键/事件名

- `node:crypto`
- `node:http`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
