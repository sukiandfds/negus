# `ui-feishu/shared/features/project-directory/components/ConversationRows.tsx`

> 审计日期：2026-12-27 · 223 行 · 角色：React UI 组件 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

员工、项目和子对话的分组行：置顶、更多操作、展开/收起 Presence 与状态标记。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationOrigin.tsx`、`ui-feishu/shared/components/SmallTag.tsx`、`ui-feishu/shared/components/Avatar.tsx`、`ui-feishu/shared/features/project-directory/model/presentation.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/project-directory/hooks/usePinnedConversations.ts`、`ui-feishu/shared/features/conversations/model/taskNotice.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`
- 被以下文件引用：`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`
- 导出：`ConversationRows`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 16 行。
- `setTimeout`：第 71 行。

## 可能冲突与精简点

- 使用 `usePresence` 保留退出节点，同时包含额外计时/回调；CSS 动画被覆盖或结束事件缺失时，保留态可能滞后。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/components/ConversationRows.tsx`。
- 结论依据：完整读取该文件（223 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
