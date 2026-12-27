# `ui-feishu/shared/shared/api/conversationScope.ts`

> 审计日期：2026-12-27 · 31 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

「通用前端基础设施」中的TypeScript 数据/逻辑/样式绑定模块，导出 `conversationIdentity, currentConversationId, conversationQuery, withConversation, resolveConversationId`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-directory/data/projectDirectoryApi.ts`
- 被以下文件引用：`ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.tsx`、`ui-feishu/shared/features/context-management/data/contextApi.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/data/followUpQueueApi.ts`、`ui-feishu/shared/features/conversations/hooks/useFollowUpQueue.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`、`ui-feishu/shared/features/execution/data/executionApi.ts`、`ui-feishu/shared/features/goals/data/goalApi.ts`、`ui-feishu/shared/features/goals/hooks/useThreadGoal.ts`、`ui-feishu/shared/features/models/data/modelApi.ts` 等
- 导出：`conversationIdentity`、`currentConversationId`、`conversationQuery`、`withConversation`、`resolveConversationId`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`conversationIdentity`.

## 证据

- 文件：`ui-feishu/shared/shared/api/conversationScope.ts`。
- 结论依据：完整读取该文件（31 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
