# `ui-feishu/shared/features/desktop/CurrentTasksWidget.module.css`

> 审计日期：2026-12-27 · 59 行 · 角色：局部 CSS 模块 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

工作台“当前任务”紧凑卡片及放大弹窗的样式。

## 选择器与结构

- 规则所在文件大小：59 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.row > svg`：第 4, 38 行
  - `.row`：第 7, 38 行
  - `.status`：第 13, 38 行
  - `.dialog`：第 20, 38 行
  - `.panel`：第 23, 38 行
  - `.body`：第 26, 38 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`enter`（第 37 行）
- `animation:` 使用：
  - 第 23 行：.dialog[open] { animation: enter 150ms ease-out; }
  - 第 39 行：@media (prefers-reduced-motion: reduce) { .dialog[open] { animation: none; } }
- 硬编码色值/阴影（非主题 token）：第 22 行 `.dialog::backdrop { background: #0008; }`
- `::backdrop`：第 22 行
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **组件覆盖全局弹窗动效**：`.dialog[open] { animation: enter 150ms ease-out }` 的优先级高于 motion.css 的 `:where(dialog[open])` surface-in；与其他 dialog 的入场不一致。
- **同名规则后置覆盖**：`.heading/.row/.status/.footer/.dialog` 在文件后半段再次定义以适配工作台卡片密度；修改时需同时理解两组规则。
- **硬编码背景**：dialog backdrop 写死 `#0008`。

## 可删减评估

- 前面与后半段同名规则并非都能删：后半段是桌面紧凑布局补丁，已覆盖的属性可合并，未覆盖的属性仍生效。

## 证据

- 文件：`ui-feishu/shared/features/desktop/CurrentTasksWidget.module.css`。
- 结论依据：完整读取该文件（59 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
