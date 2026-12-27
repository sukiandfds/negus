# `ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`

> 审计日期：2026-12-27 · 433 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊工作区：头部、消息/文件页签、目标、输入框、详情抽屉、转发展开和页面级动效。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/status-panel/focus/FocusControl.tsx`、`ui-feishu/shared/features/conversations/model/pendingThread.ts`、`ui-feishu/shared/features/conversations/components/UserInputDialog.tsx`、`ui-feishu/shared/features/usage-monitor/components/UsageSummaryControl.tsx`、`ui-feishu/shared/features/conversations/components/ProviderSwitchDialog.tsx`、`ui-feishu/shared/shared/state/storage.ts`、`ui-feishu/shared/features/conversations/components/FollowUpQueue.tsx`、`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx`、`ui-feishu/shared/features/conversations/components/WorkspaceActions.tsx` 等
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`ChatWorkspace`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 73 行。
- `usePageMotion（WAAPI 页面淡入）`：第 1, 74 行。
- `JSX 内联 style`：第 262, 334, 343 行。

## 可能冲突与精简点

- **三层进入动效**：`.chat-workspace`（motion.css 的 ui-fade）+ `.chat-messages`（`usePageMotion` opacity WAAPI）+ `ConversationView` 内消息入场；切线程时 `ConversationView` 还会因 `key={composerKey}` 重挂载。
- **页签切换触发隐藏节点动画**：identity 为 `tab + ":" + c.selectedId`；切到文件页时 `.chat-messages` 仅 `display:none`，WAAPI 仍可能在该节点启动/结束，再切回消息可见时动画已经结束。
- **详情抽屉**：`drawer` 通过 usePresence 保留，进入由 motion.css `.detail-panel` surface-in，退出由 data-exiting surface-out，逻辑基本一致；需与 GroupWorkspace/StatusPanel 统一。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`。
- 结论依据：完整读取该文件（433 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
