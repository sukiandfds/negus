# `ui-feishu/shared/features/desktop/WorkspacePanel.tsx`

> 审计日期：2026-12-27 · 102 行 · 角色：React UI 组件 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

「工作台桌面、任务/定时任务/时钟组件及布局编辑」中的React UI 组件页面/控件，主要导出 `WorkspacePanel`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`、`ui-feishu/shared/features/conversations/components/MessageInput.tsx`、`ui-feishu/shared/features/conversations/model/pendingThread.ts`、`ui-feishu/shared/features/conversations/model/chatRoute.ts`、`ui-feishu/shared/features/desktop/EditableDesktop.tsx`、`ui-feishu/shared/features/desktop/useDesktopWorkspace.ts`、`ui-feishu/shared/features/conversations/hooks/useProjectConversations.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.module.css`、`ui-feishu/shared/features/settings/SettingsPage.module.css`
- 被以下文件引用：`ui-feishu/shared/features/settings/SettingsPage.tsx`
- 导出：`WorkspacePanel`

## 行为与动效接入

- `调用原生 showModal`：第 48 行。
- `JSX 内联 style`：第 76 行。

## 可能冲突与精简点

- **样式跨模块**：同时借用 SettingsPage 的 featurePanel/featureHeader 与 ConversationActions 的 dialog，以及 MessageInput 的高度动画；跨模块改样式会牵动工作台和对话。
- **对话框 showModal 后由条件渲染卸载**：`discussing` 变化调用 showModal，关闭时直接 `setDiscussing(false)`，没有 exit 动画。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`。
- 结论依据：完整读取该文件（102 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
