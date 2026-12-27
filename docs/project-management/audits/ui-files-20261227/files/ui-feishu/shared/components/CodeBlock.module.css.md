# `ui-feishu/shared/components/CodeBlock.module.css`

> 审计日期：2026-12-27 · 16 行 · 角色：局部 CSS 模块 · 所属：共享 UI 组件

## 作用

代码块、流程图、原生图表放大预览的样式。

## 选择器与结构

- 规则所在文件大小：16 行；CSS 模块：是。
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 9 行 `.viewer::backdrop { background: rgb(0 0 0 / 88%); }`
- `::backdrop`：第 9 行
- `!important`：第 13 行 `.viewerSvg svg { display: block; max-width: none !important; height: auto; }`；第 14 行 `.diagram svg { display: block; max-width: none !important; height: auto; margin: auto; }`

## 可能冲突与精简点

- **固定媒体/遮罩颜色**：图表放大遮罩 `rgb(0 0 0 / 88%)` 是 intentional media backdrop；代码块本身使用 tokens。
- **全局 SVG 强制 max-width**：`.diagram svg` 与 `.viewerSvg svg` 用 `!important` 取消库内联最大宽度，修改布局时要同时核对缩放容器。

## 可删减评估

- `.viewerSvg svg` / `.diagram svg` 的 `!important` 用于覆盖第三方 SVG 内联最大宽度，删除会破坏缩放；保留。

## 证据

- 文件：`ui-feishu/shared/components/CodeBlock.module.css`。
- 结论依据：完整读取该文件（16 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
