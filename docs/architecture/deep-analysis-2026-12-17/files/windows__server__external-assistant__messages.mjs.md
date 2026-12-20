# windows/server/external-assistant/messages.mjs

- 行数：265
- 概括：导出 creatorFor、authorFor、externalMessages

## 依赖

- `../conversations/conversation-copy.mjs`
- `../conversations/conversation-service.mjs`
- `../conversations/jsonl-conversation-store.mjs`
- `../conversations/message-identity.mjs`
- `./access.mjs`
- `./invoke.mjs`
- `./submission-access.mjs`
- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 导出

- `const creatorFor` = actor => actor
- `function authorFor` (actor) {
- `function externalMessages` (root, services){

## 接口路径

- `/api/session/message`
- `/api/session/queue`

## 存储键/事件名

- `external:muse`
- `node:crypto`
- `node:fs`
- `node:path`
- `node:sqlite`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
