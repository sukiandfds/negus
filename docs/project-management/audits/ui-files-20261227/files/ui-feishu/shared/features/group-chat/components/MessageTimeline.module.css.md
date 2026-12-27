# `ui-feishu/shared/features/group-chat/components/MessageTimeline.module.css`

> 审计日期：2026-12-27 · 28 行 · 角色：局部 CSS 模块 · 所属：群聊快照、消息、成员、发送、编辑与转发

## 作用

群聊时间线对单聊滚动区、跳到底部和消息行样式的复用绑定。

## 选择器与结构

- 规则所在文件大小：28 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 12 行 composes: scrollArea from "../../conversations/components/ConversationView.module.css";；第 18 行 composes: jumpToLatest from "../../conversations/components/ConversationView.module.css";；第 22 行 composes: state from "../../conversations/components/ConversationView.module.css";；第 27 行 composes: selectMessage from "../../conversations/components/ConversationView.module.css";
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。

## 可能冲突与精简点

- **跨模块 composes**：直接组合 ConversationView 的类，样式耦合。删改单聊模块的 `scrollArea`/`jumpToLatest`/`state`/`selectMessage` 会立刻改变群聊；后续应把共享样式抽到独立文件。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。

## 证据

- 文件：`ui-feishu/shared/features/group-chat/components/MessageTimeline.module.css`。
- 结论依据：完整读取该文件（28 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
