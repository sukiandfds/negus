# `ui-feishu/shared/components/JumpToLatest/JumpToLatest.module.css`

> 审计日期：2026-12-27 · 21 行 · 角色：局部 CSS 模块 · 所属：共享 UI 组件

## 作用

“回到底部/有新消息”悬浮按钮的外观、过渡与按压反馈。

## 选择器与结构

- 规则所在文件大小：21 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.button`：第 1, 18 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 19 行 `.button { transition: background var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring); }`
- 硬编码色值/阴影（非主题 token）：第 6 行 `border: 1px solid rgba(255, 255, 255, .12);`；第 12 行 `box-shadow: var(--material-highlight), 0 7px 20px rgba(0, 0, 0, .32);`

## 可能冲突与精简点

- **硬编码颜色/阴影**：边框 `rgba(255,255,255,.12)` 和 `rgba(0,0,0,.32)` 不走主题 token，浅色主题会偏重/偏灰。
- **过渡通道**：自身 transition 只写 `background, transform`；组件可能同时命中通用 button 规则或 ConversationView 的 `.jumpToLatest` transform 动画，出现按压与入场的竞争。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/components/JumpToLatest/JumpToLatest.module.css`。
- 结论依据：完整读取该文件（21 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
