# ui-feishu/shared/features/conversations/state/conversationMerge.ts

- 行数：13
- 概括：导出 mergePendingOptimisticMessages、mergeSessionRefresh

## 依赖

- `../../../../../windows/server/conversations/message-identity.mjs`
- `../model/types`
- `./historyMerge.ts`

## 导出

- `const mergePendingOptimisticMessages` = (incoming: SessionDetail, pending: SessionMessage[]) => {
- `const mergeSessionRefresh` = (current: SessionDetail, incoming: SessionDetail): SessionDetail => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
