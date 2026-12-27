# `ui-feishu/shared/features/goals/hooks/useThreadGoal.ts`

> 审计日期：2026-12-27 · 159 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：对话目标的读取、编辑和状态切换

## 作用

「对话目标的读取、编辑和状态切换」中的TypeScript 数据/逻辑/样式绑定模块，导出 `useThreadGoal`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/conversationScope.ts`、`ui-feishu/shared/features/goals/data/goalApi.ts`、`ui-feishu/shared/features/execution/model/types.ts`、`ui-feishu/shared/features/goals/model/types.ts`、`ui-feishu/shared/features/conversations/state/conversationStore.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`
- 导出：`useThreadGoal`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 导入的 `EditableGoalStatus`（第 5 行）未使用；删除导入不影响行为（ts --noUnusedLocals 确认）。

## 证据

- 文件：`ui-feishu/shared/features/goals/hooks/useThreadGoal.ts`。
- 结论依据：完整读取该文件（159 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
