# windows/server/conversations/conversation-input.mjs

- 行数：116
- 概括：导出 submissionIdFor、assertTurnReady、submitThreadInput、deliverInput、submitWithReceipt、publishSubmitted

## 依赖

- `./message-identity.mjs`
- `./submission-model-settings.mjs`
- `./submission-recovery.mjs`

## 导出

- `function submissionIdFor` (value, threadId, actor, messages) {
- `function assertTurnReady` (status) {
- `const submitThreadInput` = (conversations, status, threadId, text, attachments, submissionId) =>
- `function deliverInput` (context, status, input) {
- `function submitWithReceipt` (execution, threadId, submissionId, status, send) {
- `function publishSubmitted` (publish, { threadId, submissionId, text, attachments, createdAt, messageId = optimisticMe
- `const acceptedInputEvent` = (threadId, submissionId, turnId, extra) => ({
- `function sendQueuedConversation` (conversations,threadId,text,attachments,requestId) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
