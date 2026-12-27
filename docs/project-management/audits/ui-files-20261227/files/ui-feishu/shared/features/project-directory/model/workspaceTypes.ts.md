# `ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`

> 审计日期：2026-12-27 · 21 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

「消息列表目录、分类手势、当前任务快照」中的TypeScript 数据/逻辑/样式绑定模块，导出 `ConversationState, DirectoryState, UsageState, Section, ConversationFilter, ChatTab, Conversation`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts`、`ui-feishu/shared/features/usage-monitor/hooks/useUsageMonitor.ts`、`ui-feishu/shared/features/conversations/model/types.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatHeader.tsx`、`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/conversations/components/ConversationDetails.tsx`、`ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx`、`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`、`ui-feishu/shared/features/group-chat/components/CreateGroupDialog.tsx`、`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`、`ui-feishu/shared/features/project-directory/components/ArchiveRangeDialog.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationOrigin.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationRows.tsx`、`ui-feishu/shared/features/project-directory/hooks/useConversationRoster.ts` 等
- 导出：`ConversationState`、`DirectoryState`、`UsageState`、`Section`、`ConversationFilter`、`ChatTab`、`Conversation`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`。
- 结论依据：完整读取该文件（21 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
