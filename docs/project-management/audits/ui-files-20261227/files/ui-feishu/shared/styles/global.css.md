# `ui-feishu/shared/styles/global.css`

> 审计日期：2026-12-27 · 93 行 · 角色：全局/功能 CSS · 所属：主题与共享样式

## 作用

全局盒模型、根节点高度、移动视口定位、字体继承、焦点轮廓和“减少动态效果”全局兜底。

## 选择器与结构

- 规则所在文件大小：93 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `*`：第 1, 85 行
  - `html`：第 3, 14, 34 行
  - `body`：第 3, 34, 39, 55 行
  - `#root`：第 3, 13, 22, 34, 44 行
  - `textarea`：第 24, 70, 71 行
  - `select`：第 24, 70, 71 行
  - `button`：第 70, 70 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `!important`：第 29 行 `font-size: var(--text-title) !important;`；第 90 行 `scroll-behavior: auto !important;`
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/styles/global.css`。
- 结论依据：完整读取该文件（93 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
