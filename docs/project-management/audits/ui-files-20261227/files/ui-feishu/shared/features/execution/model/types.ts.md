# `ui-feishu/shared/features/execution/model/types.ts`

> 审计日期：2026-12-27 · 180 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：消息发送与执行状态/时间线

## 作用

「消息发送与执行状态/时间线」中的TypeScript 数据/逻辑/样式绑定模块，导出 `ExecutionPhase, ExecutionActivity, ExecutionStatus, AssistantDeltaEvent, AssistantCommentaryEvent, SessionsChangedEvent, UserMessageSubmittedEvent, QueueChangedEvent, GoalStatusEvent, UserInputOption, UserInputQuestion, UserInputRequest, UserInputRequestedEvent, UserInputResolvedEvent, HeartbeatEvent, ProjectEvent`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/shared/model/realtime.ts`、`ui-feishu/shared/shared/model/media.ts`、`ui-feishu/shared/features/context-management/model/types.ts`、`ui-feishu/shared/features/conversations/model/followUpQueue.ts`、`ui-feishu/shared/features/goals/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/conversations/components/UserInputDialog.tsx`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationDelivery.ts`、`ui-feishu/shared/features/conversations/hooks/useFollowUpQueue.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/conversations/realtime/useConversationEvents.ts`、`ui-feishu/shared/features/conversations/state/executionHandoff.ts`、`ui-feishu/shared/features/conversations/state/executionOrder.ts` 等
- 导出：`ExecutionPhase`、`ExecutionActivity`、`ExecutionStatus`、`AssistantDeltaEvent`、`AssistantCommentaryEvent`、`SessionsChangedEvent`、`UserMessageSubmittedEvent`、`QueueChangedEvent`、`GoalStatusEvent`、`UserInputOption`、`UserInputQuestion`、`UserInputRequest`、`UserInputRequestedEvent`、`UserInputResolvedEvent` 等

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`AssistantDeltaEvent`、`AssistantCommentaryEvent`、`SessionsChangedEvent`、`UserMessageSubmittedEvent`、`QueueChangedEvent`、`GoalStatusEvent`、`UserInputOption`、`UserInputQuestion`、`UserInputRequestedEvent`、`UserInputResolvedEvent`、`HeartbeatEvent`.

## 证据

- 文件：`ui-feishu/shared/features/execution/model/types.ts`。
- 结论依据：完整读取该文件（180 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
