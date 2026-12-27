# `ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx`

> 审计日期：2026-12-27 · 96 行 · 角色：React UI 组件 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

当前任务卡片：轮询快照、摘要/列表弹窗、筛选、刷新和对话跳转。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/recordUse.ts`、`ui-feishu/shared/features/project-directory/hooks/useProjectDirectory.ts`、`ui-feishu/shared/features/agent-sharing/navigation/openAgentConversation.ts`、`ui-feishu/shared/features/desktop/useCurrentTasks.ts`、`ui-feishu/shared/features/desktop/CurrentTasksWidget.module.css`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/shared/format/dateTime.ts`
- 被以下文件引用：`ui-feishu/shared/features/desktop/EditableDesktop.tsx`
- 导出：`CurrentTasksWidget`

## 行为与动效接入

- `调用原生 showModal`：第 34 行。

## 可能冲突与精简点

- 自行调用原生 `showModal` 并条件卸载；没有统一的退出保留，关闭形态与共享弹窗不同。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx`。
- 结论依据：完整读取该文件（96 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
