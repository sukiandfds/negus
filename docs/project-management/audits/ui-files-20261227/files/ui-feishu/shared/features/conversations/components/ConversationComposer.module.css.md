# `ui-feishu/shared/features/conversations/components/ConversationComposer.module.css`

> 审计日期：2026-12-27 · 153 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

单聊输入框、编辑栏、底部工具栏、发送按钮及移动端网格布局。

## 选择器与结构

- 规则所在文件大小：153 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 83 行 .commandButton { composes: ui-tool from global; }；第 106 行 .srOnly { composes: ui-hidden from global; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.positioner`：第 1, 1, 109 行
  - `.composer`：第 1, 9, 109 行
  - `.composer textarea`：第 39, 110 行
  - `.footer`：第 62, 111 行
  - `.leadingControls`：第 70, 77, 119 行
  - `.settingsControls`：第 70, 79, 130 行
  - `.spacer`：第 80, 128 行
  - `.sendButton`：第 84, 142 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 19 行 `transition: border-color var(--duration-medium) var(--ease-out), box-shadow var(--duration-medium) var(--ease-out);`；第 96 行 `transition: var(--control-transition), opacity var(--duration-medium) var(--ease-out), transform var(--duration-press) var(--ease-out);`
- 硬编码色值/阴影（非主题 token）：第 17 行 `box-shadow: var(--material-highlight), 0 4px 16px #0002;`；第 22 行 `.composer:focus-within { border-color: var(--color-border-focus); box-shadow: var(--material-highlight), 0 6px 20px #0003, 0 0 0 3px color-mix(in srgb, var(--color-border-focus) 12%, transparent); }`

## 可能冲突与精简点

- **局部发送按钮不同步主题**：`--color-send` 在 tokens 中是不分主题的硬编码蓝色，hover 还能混白；当前没有把发送色纳入 light-dark，暗色下可能偏亮。
- **composer 阴影硬编码**：`#0002/#0003` 不随主题；composer 内 transition border/shadow 与 focus-within 同属性，专注态过渡会受到全局 reduced-motion 压缩。
- **移动/桌面布局两套 grid/flex**：`.footer`/`.leadingControls`/`.settingsControls` 在 760px 重新定义，新增控件需同时维护两套布局。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ConversationComposer.module.css`。
- 结论依据：完整读取该文件（153 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
