# `ui-feishu/shared/features/conversations/components/UserInputDialog.module.css`

> 审计日期：2026-12-27 · 152 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

问答/凭证弹窗、移动底部 sheet、对话内嵌问答卡的布局与样式。

## 选择器与结构

- 规则所在文件大小：152 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 1 行 .backdrop { composes: ui-backdrop from global; z-index: 60; }；第 4 行 composes: ui-dialog from global;；第 71 行 composes: ui-input from global;；第 80 行 .otherInput { composes: textInput; margin-top: 8px; }；第 85 行 composes: ui-submit from global;
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.backdrop`：第 1, 96 行
  - `.dialog`：第 1, 96 行
  - `.header`：第 11, 97 行
  - `.questions`：第 32, 98 行
  - `.footer`：第 82, 99 行
  - `.footer button`：第 90, 100 行
  - `.credential`：第 102, 113 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`option-check`（第 64 行）
- `animation:` 使用：
  - 第 63 行：.option:has(input[type="radio"]:checked) { border-color: var(--color-text-secondary); background: var(--color-surface-raised); animation: option-check var(--duration-overlay) var(--ease-spring); }
- `transition:` 使用：第 59 行 `transition: border-color var(--duration-medium) var(--ease-spring), background var(--duration-medium) var(--ease-spring), transform var(--duration-fast) var(--ease-spring);`
- 硬编码色值/阴影（非主题 token）：第 109 行 `.credential::backdrop { background: rgb(0 0 0 / 68%); }`；第 131 行 `box-shadow: 0 4px 18px rgb(0 0 0 / 9%);`
- `::backdrop`：第 109 行

## 可能冲突与精简点

- **同属性冲突**：`.option:active { transform: scale(...) }` 与选中后的 `@keyframes option-check`（也修改 transform）作用在同一元素；点击选中时动画和按压态抢占，缩放可能突然归零或重复。
- **动画次数**：每次 `:checked` 状态匹配触发同一 animation；切换选项会重播，但减少动效仅在全局把时长压到 0.001ms。
- **重复壳层**：`.dialog` composes ui-dialog 后再重写宽度/背景/移动端圆角；`.card` 内嵌问答又手写一套圆角、max-height、阴影和按钮行高，与弹窗样式高度重复。
- **凭证弹窗**：`.credential` 组合 `.dialog`，单独设置 z-index 60、backdrop 和移动端 margin；与普通问答弹窗共享过多选择器，修改会互相影响。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/UserInputDialog.module.css`。
- 结论依据：完整读取该文件（152 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
