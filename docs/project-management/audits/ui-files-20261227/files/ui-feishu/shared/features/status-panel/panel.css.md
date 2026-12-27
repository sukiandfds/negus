# `ui-feishu/shared/features/status-panel/panel.css`

> 审计日期：2026-12-27 · 107 行 · 角色：全局/功能 CSS · 所属：对话详情、活动、话题记录和目标

## 作用

对话详情/状态面板的全局 sp-* 样式，覆盖活动、话题、目标、固定和移动抽屉布局。

## 选择器与结构

- 规则所在文件大小：107 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.status-panel nav`：第 2, 105 行
  - `.status-panel nav button[aria-pressed]`：第 3, 97 行
  - `.sp-step`：第 14, 79, 80 行
  - `.sp-step time`：第 15, 16 行
  - `.sp-entry strong`：第 23, 24 行
  - `.sp-entry small`：第 23, 25, 26 行
  - `.sp-detail`：第 27, 52, 53 行
  - `.sp-period h4`：第 54, 55 行
  - `.sp-output-content`：第 58, 59 行
  - `.sp-reference code`：第 61, 64 行
  - `.status-panel summary`：第 66, 72 行
  - `.sp-badge`：第 79, 80 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 2 行 `.detail-panel.status-panel{position:absolute;inset:0 0 0 auto;z-index:15;width:min(354px,100%);box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;padding:0;background:var(--color-sidebar);color:var(--color-text);border:0;box-shadow:-6px 0 20px #0002;font:var(--text-body)/1.42 var(--font-sans);--sp-line:var(--color-border);--sp-gutter:clamp(12px,5vw,18px)}`

## 可能冲突与精简点

- **全局非模块样式**：只被 StatusPanel 导入，但所有 `.sp-*` 选择器进入全局 CSS，任何未加作用域的复用都可能冲突；与 focus.css 共同控制同一面板。
- **和历史/交互动效不稳定**：大量 `details` 依赖 motion.css 的 details::details-content 过渡，同时 TopicDetails 对展开内容条件渲染；展开瞬间可能同时出现高度过渡和节点淡入。
- **固定颜色**：`#0002` 阴影、`#55b947` 连接图标（在 TSX）绕过主题。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/status-panel/panel.css`。
- 结论依据：完整读取该文件（107 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
