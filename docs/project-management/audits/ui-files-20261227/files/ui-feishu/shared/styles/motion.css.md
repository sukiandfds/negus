# `ui-feishu/shared/styles/motion.css`

> 审计日期：2026-12-27 · 47 行 · 角色：全局/功能 CSS · 所属：主题与共享样式

## 作用

主题级通用动效：共享按钮过渡、页面/面板淡入、弹层入场、退出动画和 details 展开过渡。

## 选择器与结构

- 规则所在文件大小：47 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `[role="tab"]`：第 3, 6, 9 行
  - `:where(nav button`：第 6, 9 行
  - `.list-filters button`：第 6, 9 行
  - `:is(.status-panel`：第 27, 32 行
  - `.focus-body`：第 27, 32 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`surface-in`（第 36 行）、`surface-out`（第 44 行）
- `animation:` 使用：
  - 第 18 行：animation:ui-fade var(--duration-medium) var(--ease-out);
  - 第 21 行：animation:surface-in var(--duration-menu) var(--ease-out);
  - 第 23 行：dialog[open]::backdrop { animation:ui-fade var(--duration-medium) var(--ease-out) }
  - 第 24 行：.detail-panel { animation:surface-in var(--duration-overlay) var(--ease-out); --surface-x:12px; --surface-y:0px }
  - 第 42 行：animation:surface-out var(--duration-fast) var(--ease-out) both !important;
- `transition:` 使用：第 4 行 `transition:var(--control-transition), border-color var(--duration-fast) var(--ease-out),`；第 12 行 `transition:var(--control-transition), scale var(--duration-press) var(--ease-out);`；第 31 行 `transition:block-size var(--duration-medium) var(--ease-out), content-visibility var(--duration-medium) allow-discrete;`
- `::backdrop`：第 23 行
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **双重点击缩放**：按钮规则使用 `scale: var(--press-scale-small)`，而 style.css/controls.css 多个按钮仍用 `transform: scale(...)`；`transform` 与独立 `scale` 会叠加，且后加载组件的 transition 经常只声明 transform，导致 scale 立即跳变（如 `.list-filters button`、`.chat-tabs button`、`.ui-tool`）。
- **入场/退场动画通道不一致**：组件 enter 可能由 `ui-dialog-in`/`rail-in`/`editor-in` 的 `transform` 驱动，exit 统一由 `[data-exiting]` 的 `translate` 驱动；快速关闭时旧 transform 会被替换，产生位置跳变。
- **页面级动效重复**：`:where(.settings-overlay, .sp-body, .content-panel, .feishu-app > main, ... [role=tabpanel])` 会在内部页面、抽屉或 WAAPI 淡入之外再叠一层 opacity 动画，出现嵌套淡入。
- **选择器优先级设计不透明**：`[role="dialog"]` 等用 `:where`，而 controls.css 的 `.ui-dialog`/`.ui-modal[open]` 会覆盖它；不同弹窗继承了不同动画，排查时需按 specificity 和 CSS 层推断。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/styles/motion.css`。
- 结论依据：完整读取该文件（47 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
