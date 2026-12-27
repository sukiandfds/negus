# `ui-feishu/shared/features/status-panel/focus/focus.css`

> 审计日期：2026-12-27 · 46 行 · 角色：全局/功能 CSS · 所属：对话详情、活动、话题记录和目标

## 作用

对话目标摘要、详情浮层、最近目标选项、输入和焦点状态样式。

## 选择器与结构

- 规则所在文件大小：46 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.focus-summary .focus-line`：第 2, 26 行
  - `.focus-summary .focus-body>label`：第 6, 32 行
  - `.focus-body blockquote`：第 11, 15 行
  - `.focus-options`：第 34, 45 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 11 行：.focus-summary>.focus-body { position:absolute; z-index:10; inset:100% 8px auto; max-height:min(46dvh, calc(var(--app-viewport-height,100dvh) * .5), 420px); overflow:auto; overscroll-behavior:contain; box-shadow:var(--shadow-menu); padding:12px 14px; border:1px solid var(--color-border); border-radius:var(--radius-card); background:var(--color-sidebar); animation:ui-fade var(--duration-medium) var(--ease-out) }
  - 第 26 行：@media(prefers-reduced-motion:reduce) { .focus-summary,.focus-summary>.focus-body { animation:none } }
  - 第 45 行：.focus-options { animation:surface-in var(--duration-medium) var(--ease-out); --surface-y:-4px }
- `transition:` 使用：第 5 行 `.focus-summary .focus-line>button>svg { flex:none; transition:transform var(--duration-fast) var(--ease-out) }`

## 可能冲突与精简点

- **双层目标动效**：`.focus-summary>.focus-body` 使用 ui-fade，退出由全局 `[data-exiting]` surface-out；同文件 `.focus-options` 用 surface-in 入场、条件卸载无退出。
- **动画减少处理不统一**：只在文件末尾给 `focus-summary`/`focus-body` 写 animation:none，`focus-options` 依赖 global 规则；`focus-body` 内 `details` 还命中 motion.css 的 details 过渡。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/focus/focus.css`。
- 结论依据：完整读取该文件（46 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
