# windows/tests/history-readonly.fixture.mjs

- 行数：151
- 概括：导出 createHistoryFixture

## 依赖

- `../server/context-management/context-management-service.mjs`
- `../server/conversations/app-server-conversation-store.mjs`
- `../server/conversations/conversation-service.mjs`
- `../server/conversations/jsonl-conversation-store.mjs`
- `../server/conversations/provider-conversation-store.mjs`
- `../server/conversations/routes/conversation-routes.mjs`
- `../server/execution/execution-tracker.mjs`
- `../server/follow-up-queue/follow-up-queue-service.mjs`
- `../server/http/system-routes.mjs`
- `../server/models/model-provider-service.mjs`
- `./fixtures/rollout-message.mjs`
- `node:fs/promises`
- `node:http`
- `node:os`
- `node:path`
- `node:sqlite`
- `node:zlib`

## 导出

- `const createHistoryFixture` = async ({ legacySuccess = false, failedFinal = false } = {}) => {

## 接口路径

- `/api/media/fixture`
- `/api/media/photo`
- `/api/model-channels`
- `/api/model-defaults`
- `/api/models`

## 存储键/事件名

- `node:http`
- `node:os`
- `node:path`
- `node:sqlite`
- `node:zlib`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
