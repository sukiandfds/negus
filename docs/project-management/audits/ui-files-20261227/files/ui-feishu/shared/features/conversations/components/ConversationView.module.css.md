# `ui-feishu/shared/features/conversations/components/ConversationView.module.css`

> 审计日期：2026-12-27 · 71 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊消息列表、消息气泡、操作栏、发送/加载动画和跳到底部按钮定位。

## 选择器与结构

- 规则所在文件大小：71 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 4 行 .scrollArea { composes: ui-scroll from global; height: 100%; min-height: 0; overflow-y: auto; overflow-anchor: none; scrollbar-gutter: stable; padding: 26px 24px 20px; -webkit-overflow-scrolling: touch; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.scrollArea`：第 3, 41, 50 行
  - `.conversation`：第 4, 68 行
  - `.message`：第 5, 41 行
  - `.message > :global(.avatar)`：第 7, 42 行
  - `.user`：第 8, 43 行
  - `.liveSending`：第 12, 13 行
  - `.sending`：第 12, 14 行
  - `.userBubble`：第 16, 17, 44, 70 行
  - `.assistantBody`：第 16, 20, 44, 70 行
  - `.timestamp`：第 33, 34 行
  - `.authorName`：第 33, 35 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`jump-in`（第 3 行）、`message-in`（第 7 行）、`sending-reveal`（第 16 行）、`send-in`（第 67 行）、`preview-in`（第 68 行）
- `animation:` 使用：
  - 第 2 行：.jumpToLatest { position: absolute; z-index: 4; right: 50%; bottom: 12px; translate: 50% 0; animation: jump-in var(--duration-overlay) var(--ease-spring); }
  - 第 6 行：.message { position: relative; padding: 0 0 24px 48px; min-height: 58px; animation: message-in var(--duration-medium) var(--ease-out); }
  - 第 14 行：.liveSending { animation: var(--spin-animation) .8s linear infinite; }
  - 第 15 行：.sending { opacity: 0; animation: var(--spin-animation) .8s linear infinite, sending-reveal 0s 10s forwards; }
  - 第 39 行：.older svg { width: 16px; height: 16px; animation: var(--spin-animation) .8s linear infinite; }
  - 第 56 行：.modelSwitch svg { width: 14px; height: 14px; animation: var(--spin-animation) .8s linear infinite; }
  - 第 63 行：:global(.chat-surface) .message { animation:none; }
  - 第 64 行：:global(.chat-surface) .message[data-submitting] .userBubble { animation:send-in 200ms cubic-bezier(.21,.76,.21,1); }
  - 第 65 行：:global(.chat-surface) .message[data-submitting] .userBubble img { animation:preview-in 200ms ease-out; transform-origin:bottom left; }
- `transition:` 使用：第 29 行 `.message .actionRow { opacity: 0; transition: opacity var(--duration-fast) var(--ease-out); }`
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- 文件自定义了关键帧；它不是 `ui-*` 主题动画，后续若通用弹层/面板变更，容易与全局入场重复或产生不同节奏。
- 存在字面时长/曲线；主题时长调整后该处不会同步变化。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ConversationView.module.css`。
- 结论依据：完整读取该文件（71 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
