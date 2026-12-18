# ui-feishu/shared/features/conversations/state/optimisticMessage.ts

- 行数：52
- 概括：导出 createSubmissionId、messageContentBlocks、createOptimisticMessage、beginOptimisticSend、queuedTranscriptMessage、deliveryPatch

## 依赖

- `../../../../../windows/server/conversations/message-identity.mjs`
- `../../../shared/api/occupation.ts`
- `../../../shared/model/media`
- `../model/followUpQueue`
- `../model/types`

## 导出

- `const createSubmissionId` = (): string => {
- `const messageContentBlocks` = (messageId: string, text: string, attachments: MediaFile[]): ContentBlock[] => {
- `const createOptimisticMessage` = (
- `function beginOptimisticSend` <T>(text: string, files: MediaFile[], publish: (message: SessionMessage & { submissionId: 
- `function queuedTranscriptMessage` (item: FollowUpQueueItem, dispatchedId?: string) {
- `function deliveryPatch` (state: SessionMessage["deliveryState"], error?: string, turnId?: string) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
