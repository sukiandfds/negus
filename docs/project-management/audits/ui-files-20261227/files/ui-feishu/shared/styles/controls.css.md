# `ui-feishu/shared/styles/controls.css`

> 审计日期：2026-12-27 · 162 行 · 角色：全局/功能 CSS · 所属：主题与共享样式

## 作用

共享控件与浮层基础：滚动条、图标/文本按钮、菜单、遮罩、对话框、弹层、字段和按压反馈，并定义 ui-* 动画。

## 选择器与结构

- 规则所在文件大小：162 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.ui-tool`：第 28, 109 行
  - `:is(.ui-tool`：第 48, 49 行
  - `.ui-trigger`：第 61, 108 行
  - `.ui-trigger svg`：第 79, 108 行
  - `.ui-menu`：第 80, 87, 91 行
  - `.ui-backdrop`：第 111, 121, 134 行
  - `.ui-dialog`：第 122, 123, 124 行
  - `.ui-modal`：第 123, 136 行
  - `.ui-sheet`：第 131, 134 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`ui-fade`（第 1 行）、`ui-spin`（第 2 行）、`ui-dialog-in`（第 3 行）、`ui-menu-in`（第 7 行）
- `animation:` 使用：
  - 第 90 行：animation: ui-menu-in var(--duration-menu) var(--ease-out);
  - 第 122 行：.ui-backdrop, .ui-modal::backdrop { animation: ui-fade var(--duration-medium) var(--ease-out); }
  - 第 123 行：.ui-dialog, .ui-modal[open] { animation: ui-dialog-in var(--duration-overlay) var(--ease-spring); }
- `transition:` 使用：第 18 行 `transition: scrollbar-color var(--duration-fast) var(--ease-out);`；第 41 行 `transition: var(--control-transition), transform var(--duration-press) var(--ease-out);`；第 59 行 `transition: transform var(--duration-press) var(--ease-out), opacity var(--duration-fast) var(--ease-out);`；第 77 行 `transition: var(--control-transition);`；第 151 行 `transition: background var(--duration-fast) var(--ease-out), transform var(--duration-press) var(--ease-out);`
- 硬编码色值/阴影（非主题 token）：第 120 行 `background: rgb(0 0 0 / 56%);`
- `::backdrop`：第 122 行

## 可能冲突与精简点

- **与 motion.css 冲突**：`.ui-tool` 的 `:active` 使用 `transform: scale(...)`，motion.css 又对 `.ui-tool` 使用独立 `scale`；同时动画时实际缩放约为两个系数相乘，且层叠使 `scale` 的 transition 可能丢失。
- **弹层动画不统一**：`.ui-menu/.ui-dropdown` 使用 `ui-menu-in`；普通 `role=dialog` 浮层命中 motion.css 的 `surface-in`；`.ui-dialog`/`.ui-modal[open]` 用 `ui-dialog-in`。三套关键帧并存，时长、位移和 easing 不同。
- **退出依赖外部 `data-exiting`**：这里只定义入场，关闭时依赖 motion.css 的全局 `surface-out !important`；未使用 `usePresence` 的调用方直接移除 DOM，没有退出过程。
- **视觉令牌未覆盖完整**：遮罩色、部分阴影和尺寸仍写死，和组件模块内自建对话框重复。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/styles/controls.css`。
- 结论依据：完整读取该文件（162 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
