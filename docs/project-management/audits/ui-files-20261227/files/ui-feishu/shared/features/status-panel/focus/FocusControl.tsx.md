# `ui-feishu/shared/features/status-panel/focus/FocusControl.tsx`

> 审计日期：2026-12-27 · 105 行 · 角色：React UI 组件 · 所属：对话详情、活动、话题记录和目标

## 作用

「对话详情、活动、话题记录和目标」中的React UI 组件页面/控件，主要导出 `FocusDetails, CreateFocus, FocusControl`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/conversations/state/conversationStore.ts`、`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/goals/components/GoalControl.module.css`、`ui-feishu/shared/features/status-panel/focus/useFocus.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/status-panel/focus/FocusActivity.tsx`
- 导出：`FocusDetails`、`CreateFocus`、`FocusControl`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 4, 41 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/focus/FocusControl.tsx`。
- 结论依据：完整读取该文件（105 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
