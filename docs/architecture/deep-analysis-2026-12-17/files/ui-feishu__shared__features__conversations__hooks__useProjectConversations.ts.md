# ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts

- 行数：394
- 概括：导出 useProjectConversations

## 依赖

- `../../../../../windows/server/execution/protocol.mjs`
- `../../../shared/api/conversationScope`
- `../../../shared/model/media`
- `../../../shared/model/realtime`
- `../../context-management/hooks/useContextManagement`
- `../../execution/data/executionApi`
- `../../execution/hooks/useCodexExecution`
- `../../execution/model/types`
- `../../goals/hooks/useThreadGoal`
- `../data/conversationApi`
- `../model/pendingThread`
- `../model/types`
- `../realtime/useConversationEvents`
- `../state/conversationStore`
- `../state/initialConversation`
- `../state/optimisticMessage`
- `./useConversationCatalog`
- `./useConversationDelivery`
- `./useConversationDrafts`
- `./useConversationLocationSync`
- `./useConversationModel`
- `./useConversationSession`
- `./useFollowUpQueue`
- `react`

## 导出

- `function useProjectConversations` (shared?: SharedCatalog & { store: ConversationStore; connected: boolean }) {

## 存储键/事件名

- `negus:directory-changed`
- `negus:realtime-recovered`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
