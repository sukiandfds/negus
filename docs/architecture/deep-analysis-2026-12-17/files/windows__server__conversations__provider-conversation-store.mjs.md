# windows/server/conversations/provider-conversation-store.mjs

- 行数：360
- 概括：导出 createProviderConversationStore

## 依赖

- `../models/model-defaults-store.mjs`
- `../models/provider-sessions.mjs`
- `../models/provider-transfer.mjs`
- `../models/reasoning-efforts.mjs`
- `../persistence/json-file.mjs`
- `../tasks/model-policy.mjs`
- `./conversation-copy.mjs`
- `./native-resume.mjs`
- `./provider-history.mjs`
- `./provider-messaging.mjs`
- `./provider-models.mjs`
- `./rollout-file.mjs`
- `./rollout-summary.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const createProviderConversationStore` = ({ current, providers, createStore, historyFor = async () => current, stateFile, provide

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
