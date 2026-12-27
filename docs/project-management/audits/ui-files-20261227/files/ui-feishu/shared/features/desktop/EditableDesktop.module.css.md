# `ui-feishu/shared/features/desktop/EditableDesktop.module.css`

> 审计日期：2026-12-27 · 56 行 · 角色：局部 CSS 模块 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

工作台可编辑画布、区域拖拽/缩放/绘制、菜单和图片区样式。

## 选择器与结构

- 规则所在文件大小：56 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.moreButton`：第 2, 3 行
  - `.customizing`：第 12, 17 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 28 行 `.editing:not(.dragging) .tile { transition: left 160ms ease, top 160ms ease, width 160ms ease, height 160ms ease; }`；第 54 行 `@media (prefers-reduced-motion: reduce) { .tile { transition: none; } }`
- 硬编码色值/阴影（非主题 token）：第 42 行 `.contextMenu { width: min(280px, calc(100vw - 40px)); padding: 8px; border: 1px solid var(--color-border-strong); border-radius: var(--radius-card); background: var(--color-surface); color: var(--color-text); box-shadow: 0 12px 40px #0004; }`；第 43 行 `.contextMenu::backdrop { background: #0005; }`
- `::backdrop`：第 43 行
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **动效未走主题时长**：`.editing:not(.dragging) .tile { transition: left/top/width/height 160ms ease }`，主题令牌是 150/200/225/250/300ms 和非线性曲线，拖动松手的手感与其他界面不统一。
- **同一类重复声明**：`.moreButton` 基础定义后马上再用一条覆盖 bottom/top/圆角；可合并成一条，当前不改变行为。
- **同属性动效**：区域缩放/移动靠 left/top/width/height 过渡，会触发布局；若要避免抖动应迁移到 CSS `translate` / `scale` + transform origin。

## 可删减评估

- `.moreButton` 在 3–4 行被紧接着覆盖；合并为一条（top:0、bottom:auto、圆角最终值）不会改变行为，是低风险删减。

## 证据

- 文件：`ui-feishu/shared/features/desktop/EditableDesktop.module.css`。
- 结论依据：完整读取该文件（56 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
