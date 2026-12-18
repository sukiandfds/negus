# ui-feishu/shared/features/conversations/hooks/useConversationSession.ts

- 行数：98
- 概括：导出 presentConversationError、useConversationSession

## 依赖

- `../../../../../windows/server/conversations/message-identity.mjs`
- `../data/conversationApi`
- `../model/pendingThread`
- `../model/types`
- `../state/conversationMerge`
- `../state/conversationStore`
- `../state/initialConversation`
- `react`

## 导出

- `const presentConversationError` = (reason: unknown) => {
- `function useConversationSession` (initial: InitialConversationState, sharedStore?: ConversationStore) {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
