# `ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`

> 审计日期：2026-12-27 · 244 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

对话预览/历史快照缓存、内存索引和 IndexedDB 持久化，供首屏和详情恢复。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/state/cacheContent.ts`、`ui-feishu/shared/features/conversations/model/taskNotice.ts`、`ui-feishu/shared/features/project-directory/model/types.ts`、`ui-feishu/shared/features/project-directory/data/conversationPins.ts`、`ui-feishu/shared/features/group-chat/model/types.ts`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/shared/state/storage.ts`
- 被以下文件引用：`ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationCatalog.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationSession.ts`、`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`、`ui-feishu/shared/features/conversations/state/conversationStore.ts`、`ui-feishu/shared/features/conversations/state/initialConversation.ts`、`ui-feishu/shared/features/group-chat/data/groupApi.ts`、`ui-feishu/shared/features/group-chat/data/groupSnapshot.ts`、`ui-feishu/shared/features/group-chat/hooks/useGroupChats.ts`、`ui-feishu/shared/features/project-directory/hooks/usePageSnapshot.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts` 等
- 导出：`CachedConversation`、`ConversationSnapshot`、`flushConversationSnapshot`、`openConversationCache`、`readConversationSnapshot`、`PREVIEW_SIZE`、`PAGE_SIZE`、`groupPreviews`、`readCachedRecord`、`readHistoryCache`、`restoreConversationCache`、`mergeListRow`、`writeConversationSnapshot`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`CachedConversation`、`ConversationSnapshot`.

## 证据

- 文件：`ui-feishu/shared/features/conversations/data/conversationSnapshot.ts`。
- 结论依据：完整读取该文件（244 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
