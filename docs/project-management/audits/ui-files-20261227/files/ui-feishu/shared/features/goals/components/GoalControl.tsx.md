# `ui-feishu/shared/features/goals/components/GoalControl.tsx`

> 审计日期：2026-12-27 · 98 行 · 角色：React UI 组件 · 所属：对话目标的读取、编辑和状态切换

## 作用

「对话目标的读取、编辑和状态切换」中的React UI 组件页面/控件，主要导出 `GoalControl`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/goals/model/types.ts`、`ui-feishu/shared/features/goals/components/GoalControl.module.css`、`ui-feishu/shared/features/goals/components/GoalObjectiveEditor.tsx`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`
- 导出：`GoalControl`

## 行为与动效接入

- `通过 portal 挂到 body`：第 3, 84 行。
- `setInterval`：第 37 行。

## 可能冲突与精简点

- 按需动态加载可能使组件首次出现时多一层等待；加载失败/等待态需要沿用同一动效主题。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/goals/components/GoalControl.tsx`。
- 结论依据：完整读取该文件（98 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
