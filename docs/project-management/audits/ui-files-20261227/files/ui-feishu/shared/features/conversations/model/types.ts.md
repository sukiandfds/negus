# `ui-feishu/shared/features/conversations/model/types.ts`

> 审计日期：2026-12-27 · 113 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

「单聊对话的读取、渲染、输入、发送、队列与操作」中的TypeScript 数据/逻辑/样式绑定模块，导出 `SubmissionModelSettings, MessageRole, SessionSource, ContentSyncState, ProjectInfo, MarkdownBlock, OptionsBlock, ImageBlock, AudioBlock, VideoBlock, FileBlock, ContentBlock, SessionMessage, BodyPreview, SessionSummary, SessionDetail, ConversationPresentation, ExternalWorkRecord`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/model/media.ts`、`ui-feishu/shared/features/status-panel/focus/useFocus.ts`、`ui-feishu/shared/features/execution/model/types.ts`、`ui-feishu/shared/features/context-management/model/types.ts`、`ui-feishu/shared/features/goals/model/types.ts`、`ui-feishu/shared/features/conversations/model/followUpQueue.ts`、`ui-feishu/shared/features/execution/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/conversations/components/ExternalWorkResult.tsx`、`ui-feishu/shared/features/conversations/components/OccupationNotice.tsx`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationCatalog.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationDelivery.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationDrafts.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationModel.ts` 等
- 导出：`SubmissionModelSettings`、`MessageRole`、`SessionSource`、`ContentSyncState`、`ProjectInfo`、`MarkdownBlock`、`OptionsBlock`、`ImageBlock`、`AudioBlock`、`VideoBlock`、`FileBlock`、`ContentBlock`、`SessionMessage`、`BodyPreview` 等

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`MessageRole`、`SessionSource`、`MarkdownBlock`、`OptionsBlock`、`AudioBlock`、`VideoBlock`、`FileBlock`.

## 证据

- 文件：`ui-feishu/shared/features/conversations/model/types.ts`。
- 结论依据：完整读取该文件（113 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
