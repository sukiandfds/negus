# `ui-feishu/shared/shared/state/localCache.ts`

> 审计日期：2026-12-27 · 85 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

「通用前端基础设施」中的TypeScript 数据/逻辑/样式绑定模块，导出 `readLocalCache, writeLocalCache, CachedResource, createCachedResource`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/state/storage.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/hooks/useConversationCatalog.ts`、`ui-feishu/shared/features/conversations/hooks/useConversationDrafts.ts`、`ui-feishu/shared/features/conversations/state/initialConversation.ts`、`ui-feishu/shared/features/desktop/AutomationsWidget.tsx`、`ui-feishu/shared/features/desktop/useCurrentTasks.ts`、`ui-feishu/shared/features/desktop/useDesktopWorkspace.ts`、`ui-feishu/shared/features/desktop/useWorkspacePreference.ts`、`ui-feishu/shared/features/intelligence-efficiency/components/IntelligenceEfficiencyControl.tsx`、`ui-feishu/shared/features/models/data/modelCatalogCache.ts`、`ui-feishu/shared/features/models/hooks/useChannelCatalog.ts`、`ui-feishu/shared/features/models/model/modelDefaults.ts`、`ui-feishu/shared/features/project-directory/data/conversationPins.ts` 等
- 导出：`readLocalCache`、`writeLocalCache`、`CachedResource`、`createCachedResource`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`CachedResource`.

## 证据

- 文件：`ui-feishu/shared/shared/state/localCache.ts`。
- 结论依据：完整读取该文件（85 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
