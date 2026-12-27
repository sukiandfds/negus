# `ui-feishu/shared/features/conversations/components/SlashCommandMenu.module.css`

> 审计日期：2026-12-27 · 90 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：90 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.menu`：第 1, 89 行
  - `.groupHeader`：第 27, 36 行
  - `.option`：第 27, 50 行
  - `.text strong`：第 76, 78 行
  - `.text small`：第 76, 79 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 17 行：animation: var(--fade-animation) var(--duration-overlay) var(--ease-spring);
- `transition:` 使用：第 49 行 `.groupHeader > svg { transition: transform .14s ease; }`
- 硬编码色值/阴影（非主题 token）：第 15 行 `box-shadow: var(--material-highlight), 0 16px 42px rgb(0 0 0 / 48%);`

## 可能冲突与精简点

- **菜单入场独立**：使用 ui-fade + 250ms + spring，而共享 ui-menu 是 ui-menu-in 200ms；hover/active 背景分别只设 surface-raised，与 controls 的 active 规则可能叠加。
- **固定阴影**：0 16px 42px rgb(0 0 0 / 48%) 不走 shadow token。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/SlashCommandMenu.module.css`。
- 结论依据：完整读取该文件（90 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
