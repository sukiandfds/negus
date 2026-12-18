# windows/server/conversations/message-identity.mjs

- 行数：65
- 概括：Compare messages inside one conversation/room. Text and turn ID alone are never identities.

## 文件说明

Compare messages inside one conversation/room. Text and turn ID alone are never identities.

## 导出

- `const codexMessageId` = (turnId, itemId) => `codex:${encodeURIComponent(turnId || "unknown")}:${encodeURICompone
- `const optimisticMessageId` = submissionId => prefix + submissionId;
- `const isOptimisticId` = id => typeof id === "string" && id.startsWith(prefix);
- `const optimisticSubmissionId` = id => isOptimisticId(id) ? id.slice(prefix.length) : "";
- `const submissionIdOf` = value => value.submissionId || value.clientMessageId
- `const protocolUserSubmission` = item => item?.type === "userMessage" ? submissionIdOf(item) : "";
- `const containsSubmittedInput` = (items, submissionId) =>
- `const clientKey` = m => {
- `function sameSubmission` (left, right) {
- `function indexMessages` (messages, { includeWork = false } = {}) {
- `function mergeIdentified` (messages, resolve) {
- `const receiptMatches` = (message, receipt) => message.turnId === receipt.turnId

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
