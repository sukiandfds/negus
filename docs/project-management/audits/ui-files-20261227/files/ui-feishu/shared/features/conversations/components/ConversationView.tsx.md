# `ui-feishu/shared/features/conversations/components/ConversationView.tsx`

> 审计日期：2026-12-27 · 496 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊消息时间线：消息行、滚动跟随/历史加载、定位、回弹、选区和跳到底部。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/hooks/useMessageLocation.ts`、`ui-feishu/shared/features/conversations/model/pendingThread.ts`、`ui-feishu/shared/shared/hooks/useEdgeBounce.ts`、`ui-feishu/shared/features/conversations/realtime/latencyReceipts.ts`、`ui-feishu/shared/features/conversations/components/OccupationNotice.tsx`、`ui-feishu/shared/features/conversations/state/executionHandoff.ts`、`ui-feishu/shared/components/Avatar.tsx`、`ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts`、`ui-feishu/shared/components/JumpToLatest/JumpToLatest.tsx`、`ui-feishu/shared/features/conversations/model/types.ts`、`ui-feishu/shared/features/conversations/components/MessageActions.tsx`、`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx` 等
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`
- 导出：`Message`、`ConversationViewHandle`、`ConversationView`

## 行为与动效接入

- `setTimeout`：第 411 行。
- `事件监听`：第 424 行。
- `data-submitting 发送动效`：第 112 行。

## 可能冲突与精简点

- **单聊和群聊的消息入场不同**：`.message` 默认动画 `message-in`，`.chat-surface .message` 才设 `animation:none`；群聊通过 `MessageTimeline` 复用 `Message` 但不在 `.chat-surface`，历史补载/重挂载时整批消息会重新淡入。
- **同一元素多动画通道**：`.jumpToLatest` 使用 `translate` 定位同时 `jump-in` 用 `transform`，按压态 `button:active` 也改 transform；快速点击/入场阶段可能互相覆盖视觉变换。
- **滚动回弹写死参数**：`useEdgeBounce` 固定 220ms、ease-out，与主题时长/曲线脱节；不过它检查了 reduce。
- **position/history 重建**：虚拟化没有，加载旧消息会新增 React 节点；无 `animation:none` 时会重播 message-in。当前单聊已经针对 `.chat-surface` 做了局部屏蔽。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ConversationView.tsx`。
- 结论依据：完整读取该文件（496 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
