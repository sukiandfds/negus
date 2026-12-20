# windows/server/conversations/submission-recovery.mjs

- 行数：64
- 概括：导出 lookupSubmission、verifySteer、submissionReceipt、recoverSubmission

## 依赖

- `./message-identity.mjs`

## 导出

- `function lookupSubmission` ({ threadId, submissionId, createdAt }, binding,
- `function verifySteer` (entry, binding, context) {
- `function submissionReceipt` (threadId, submissionId, status, result) {
- `const recoverSubmission` = (store, id, binding, context) =>

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
