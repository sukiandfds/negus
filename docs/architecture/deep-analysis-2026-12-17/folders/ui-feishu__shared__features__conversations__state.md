# 目录：ui-feishu/shared/features/conversations/state/

- 子树文件数：10（直接子文件 10）

## 直接文件

- [conversationBatch.ts](ui-feishu__shared__features__conversations__state__conversationBatch.ts.md)（50 行）：FEAT-001, 2026-10-30: fixed first ten, then remaining changes; publish each batch together.
- [conversationMerge.ts](ui-feishu__shared__features__conversations__state__conversationMerge.ts.md)（13 行）：导出 mergePendingOptimisticMessages、mergeSessionRefresh
- [conversationStore.ts](ui-feishu__shared__features__conversations__state__conversationStore.ts.md)（461 行）：导出 ConversationStore
- [executionHandoff.ts](ui-feishu__shared__features__conversations__state__executionHandoff.ts.md)（18 行）：导出 executionHandoff
- [executionOrder.ts](ui-feishu__shared__features__conversations__state__executionOrder.ts.md)（20 行）：导出 terminalExecution、executionOrder、newerExecution、withStreamingStatus
- [forwardMessages.ts](ui-feishu__shared__features__conversations__state__forwardMessages.ts.md)（1 行）：脚本/模块（无导出）
- [historyMerge.ts](ui-feishu__shared__features__conversations__state__historyMerge.ts.md)（75 行）：导出 historyReadIsStale、compareMessageTime、orderMessageList、mergeMessageList、mergeHistory
- [initialConversation.ts](ui-feishu__shared__features__conversations__state__initialConversation.ts.md)（51 行）：导出 readInitialConversationState
- [liveTranscript.ts](ui-feishu__shared__features__conversations__state__liveTranscript.ts.md)（25 行）：导出 projectTranscript
- [optimisticMessage.ts](ui-feishu__shared__features__conversations__state__optimisticMessage.ts.md)（52 行）：导出 createSubmissionId、messageContentBlocks、createOptimisticMessage、beginOptimisticSend、queuedTranscriptMessage、deliveryPatch
