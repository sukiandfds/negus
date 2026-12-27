# `ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts`

> 审计日期：2026-12-27 · 132 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：共享 UI 组件

## 作用

「共享 UI 组件」中的TypeScript 数据/逻辑/样式绑定模块，导出 `useReturnToBottom`。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`
- 导出：`useReturnToBottom`

## 行为与动效接入

- `requestAnimationFrame`：第 93 行。
- `ResizeObserver`：第 65 行。
- `事件监听`：第 60, 61, 62, 63, 64 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- `AUTO_FOLLOW_DISTANCE`（第 3 行）从未读取；删除常量不影响任何行为（ts --noUnusedLocals 确认）。

## 证据

- 文件：`ui-feishu/shared/components/JumpToLatest/useReturnToBottom.ts`。
- 结论依据：完整读取该文件（132 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
