# windows/server/conversations/jsonl-conversation-store.mjs

- 行数：342
- 概括：导出 paginateRolloutSession、createJsonlConversationStore

## 依赖

- `./content-blocks.mjs`
- `./content-preview.mjs`
- `./conversation-title.mjs`
- `./conversation-version-store.mjs`
- `./message-identity.mjs`
- `./rollout-file.mjs`
- `./rollout-list-index.mjs`
- `./rollout-messages.mjs`
- `node:fs`
- `node:fs/promises`
- `node:path`
- `node:string_decoder`

## 导出

- `function paginateRolloutSession` (session, { before, beforeMessageId, cursor, limit } = {}) {
- `const createJsonlConversationStore` = ({ sessionRoot, fallbackSessionRoots = [], projectRoot, projectRoots = [projectRoot], re

## 存储键/事件名

- `node:fs`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
