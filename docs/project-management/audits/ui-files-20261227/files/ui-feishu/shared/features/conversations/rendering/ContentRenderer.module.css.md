# `ui-feishu/shared/features/conversations/rendering/ContentRenderer.module.css`

> 审计日期：2026-12-27 · 208 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：208 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.content h1`：第 14, 23 行
  - `.content th`：第 54, 56 行
  - `.imageThumbnail`：第 81, 125 行
  - `.imageActions`：第 171, 177 行
  - `.imageActions a`：第 172, 177 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 147 行 `background: #07080a;`；第 158 行 `color: #fff;`；第 195 行 `.imageViewerClose:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`；第 199 行 `.video { display: block; width: min(100%, 760px); max-height: 560px; margin: 14px 0; border-radius: var(--radius-card); background: #000; }`

## 可能冲突与精简点

- **媒体专用暗色面**：图片查看器、视频背景采用近黑/纯黑是媒体阅读面，和页面主题分离；若视为产品“主题管理”例外，可接受但应在 tokens 中命名。
- **缩略图动画**：`imageReady`、`thumbnailLoading`、`imageViewer` 仅结构样式，没有入场动效；图片预览的缩放主要依赖图片本身尺寸切换，避免额外动画是合理选择。
- **共享图片尺寸**：100px、520px、760px 等直接写数值，可在图层级抽出尺寸令牌但非阻塞风险。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/rendering/ContentRenderer.module.css`。
- 结论依据：完整读取该文件（208 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
