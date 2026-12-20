# windows/server/conversations/conversation-summary-service.mjs

- 行数：126
- 概括：导出 visibleConversationMessages、renderTranscript、createSummaryGenerator、createConversationSummaryService

## 依赖

- `../media/heartbeat-text.mjs`
- `../models/current-api-configuration.mjs`
- `../models/provider-probe.mjs`
- `./content-preview.mjs`
- `node:crypto`
- `node:fs/promises`
- `node:path`

## 导出

- `const visibleConversationMessages` = (messages = []) => messages
- `const renderTranscript` = messages => messages.map(m =>
- `const createSummaryGenerator` = ({ configuration = readCurrentApiConfiguration, fetchResponse = fetch } = {}) => async (
- `const createConversationSummaryService` = ({ cacheRoot, generate = createSummaryGenerator(), chunkChars = 24000 } = {}) => {

## 存储键/事件名

- `node:crypto`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
