# `ui-feishu/shared/features/conversations/components/MessageInput.tsx`

> 审计日期：2026-12-27 · 71 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

共享文本输入与发送/停止按钮；输入高度变化通过 WAAPI 从当前高度过渡到新高度。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/conversations/components/ConversationComposer.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`、`ui-feishu/shared/features/group-chat/components/GroupComposer.tsx`
- 导出：`MessageInput`、`MessageAction`

## 行为与动效接入

- `ResizeObserver`：第 36 行。
- `Web Animations API`：第 26 行。

## 可能冲突与精简点

- **高度动画与 CSS 约束**：JS 以 `height:auto -> scrollHeight` 动画，CSS textarea `max-height` 会截断视觉高度；虽然从布局测量，但 `scrollHeight` 超过 max-height 时动画目标可能与最终渲染不一致（浏览器会夹到 max-height），需要以实际渲染高度验收。
- **ResizeObserver**：仅宽度变化时重新测量，避免移动地址栏导致高度动画重复。

## 可删减评估

- 通过 tsc 未入股；`height:auto` 测量逻辑保留，直接删会导致输入框回缩/拉伸跳变。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/MessageInput.tsx`。
- 结论依据：完整读取该文件（71 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
