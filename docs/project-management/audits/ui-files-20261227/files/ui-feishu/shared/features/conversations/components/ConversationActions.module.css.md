# `ui-feishu/shared/features/conversations/components/ConversationActions.module.css`

> 审计日期：2026-12-27 · 43 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

对话更多菜单与通用对话框样式；DropdownMenu、转发、重命名、复制、建群、工作台等复用此模块。

## 选择器与结构

- 规则所在文件大小：43 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 2 行 composes: ui-glass ui-dropdown from global;；第 28 行 composes: ui-modal from global;
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.dialog footer`：第 35, 40 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 22 行 `transition: background var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring);`
- 硬编码色值/阴影（非主题 token）：第 35 行 `.dialog::backdrop { background: rgb(0 0 0 / 50%); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); }`
- `::backdrop`：第 35 行

## 可能冲突与精简点

- **菜单与对话框两套体系**：`.menu` 组合 ui-dropdown（ui-menu-in）；`.dialog` 组合 ui-modal（ui-dialog-in）。都是关闭时靠调用方移除，未接入 usePresence 的调用会瞬间消失。
- **共用面过宽**：此模块同时服务对话菜单、转发、重命名、复制、建群、工作台对话框，容器选择器和 footer 规则相互依赖；修改某个弹窗容易影响其他入口。
- **遮罩局部定义**：`dialog::backdrop` 只手写 50% 黑 + 3px blur，和其他弹窗 45/60/68% 不一致。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ConversationActions.module.css`。
- 结论依据：完整读取该文件（43 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
