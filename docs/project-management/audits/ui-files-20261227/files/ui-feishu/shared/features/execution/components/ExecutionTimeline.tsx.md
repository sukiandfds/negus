# `ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx`

> 审计日期：2026-12-27 · 112 行 · 角色：React UI 组件 · 所属：消息发送与执行状态/时间线

## 作用

「消息发送与执行状态/时间线」中的React UI 组件页面/控件，主要导出 `CompactionProgress, ExecutionNotice, ExecutionTimeline`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/execution/model/notices.d.ts`、`ui-feishu/shared/features/execution/model/types.ts`、`ui-feishu/shared/features/execution/components/ExecutionTimeline.module.css`、`ui-feishu/shared/components/CodeBlock.tsx`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/conversations/components/FollowUpQueue.tsx`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`、`ui-feishu/shared/features/status-panel/StatusPanel.tsx`
- 导出：`CompactionProgress`、`ExecutionNotice`、`ExecutionTimeline`

## 行为与动效接入

- `setInterval`：第 26, 56 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/execution/components/ExecutionTimeline.tsx`。
- 结论依据：完整读取该文件（112 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
