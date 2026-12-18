# ui-feishu/shared/features/conversations/data/conversationSnapshot.ts

- 行数：224
- 概括：导出 flushConversationSnapshot、openConversationCache、readConversationSnapshot、PREVIEW_SIZE、PAGE_SIZE、groupPreviews

## 依赖

- `../../../../../windows/server/conversations/message-identity.mjs`
- `../../../../../windows/server/conversations/user-attachment-envelope.mjs`
- `../../../shared/state/storage`
- `../../group-chat/model/types`
- `../../project-directory/data/conversationPins`
- `../../project-directory/model/types`
- `../model/types`

## 导出

- `const flushConversationSnapshot` = () => writes;
- `const openConversationCache` = () => database ||= new Promise<IDBDatabase>((resolve, reject) => {
- `const readConversationSnapshot` = () => restored;
- `const PREVIEW_SIZE` = 5;
- `const PAGE_SIZE` = 20;
- `const groupPreviews` = new Map<string, GroupSnapshot>();
- `function readCachedRecord` <T>(key: IDBValidKey, table = "metadata") {
- `function readHistoryCache` (threadId: string, preview = false) {
- `function restoreConversationCache` () {
- `function mergeListRow` (next: SessionSummary, old?: SessionSummary): SessionSummary {
- `function writeConversationSnapshot` ({ session, cachedSessions = new Map(), presentation = {}, partial, ...directory }: Snapsh

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
