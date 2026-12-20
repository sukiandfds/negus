# windows/server/conversations/conversation-provider-handoff.mjs

- 行数：184
- 概括：导出 startDirectHandoff、readDirectHistory、startDirectTurn、transferConversationThread

## 依赖

- `../execution/protocol.mjs`
- `../models/model-execution-records.mjs`
- `../models/provider-transfer.mjs`
- `../status-panel/topics.mjs`
- `./jsonl-conversation-store.mjs`
- `./message-identity.mjs`
- `./rollout-file.mjs`
- `node:fs/promises`
- `node:path`

## 导出

- `function startDirectHandoff` ({ previous, start, discard, register }) {
- `function readDirectHistory` (read, segments, active, source, options = {}) {
- `function startDirectTurn` (client, params, { topics, publicThreadId = params.threadId,
- `function transferConversationThread` ({ source, target, providers, threadId, nextThreadId = threadId, route, reasoningEffort = 

## 内部/顶层函数

- `compactHandoff`

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
