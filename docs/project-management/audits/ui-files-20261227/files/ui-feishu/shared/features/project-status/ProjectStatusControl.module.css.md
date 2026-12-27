# `ui-feishu/shared/features/project-status/ProjectStatusControl.module.css`

> 审计日期：2026-12-27 · 185 行 · 角色：局部 CSS 模块 · 所属：项目状态浮层和模型可用性检查

## 作用

项目状态触发器、浮层、进度、会话折叠和模型检查弹窗样式。

## 选择器与结构

- 规则所在文件大小：185 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 2 行 .modelDialog { composes: ui-fields from global; width: min(420px, calc(100vw - 32px)); max-height: 80dvh; overflow: auto; padding: 20px; border: 1px solid var(--color-border); border-radius: var(--radius-dialog); background: var(--color-surface); color: var(--color-text); }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.control > button`：第 9, 168 行
  - `.panel`：第 11, 169 行
  - `.conversations`：第 63, 64 行
  - `.conversationHeader`：第 98, 175 行
  - `.conversationHeader > svg:first-child`：第 112, 178 行
  - `.conversationHeader > span`：第 113, 179 行
  - `.conversationHeader time`：第 120, 180 行
  - `.conversationHeader > svg:last-child`：第 125, 181 行
  - `.eventHeading`：第 147, 182 行
  - `.eventHeading time`：第 149, 183 行
  - `.empty`：第 150, 164 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- `transition:` 使用：第 130 行 `transition: transform 140ms ease;`
- 硬编码色值/阴影（非主题 token）：第 3 行 `.modelDialog::backdrop { background: rgb(0 0 0 / 60%); }`
- `::backdrop`：第 3 行
- `!important`：第 11 行 `.activeButton { background: var(--color-surface-active) !important; color: var(--color-text) !important; }`；第 53 行 `display: inline-flex !important;`；第 55 行 `height: 27px !important;`；第 59 行 `padding: 0 !important;`；第 60 行 `border-radius: var(--radius-button) !important;`；第 100 行 `display: grid !important;`；第 106 行 `padding: 8px 0 !important;`；第 107 行 `border: 0 !important;`

## 可能冲突与精简点

- 存在字面时长/曲线；主题时长调整后该处不会同步变化。
- 存在硬编码颜色/阴影，主题切换和 future palette 调整需要逐个改。
- 遮罩色在组件内自定义，与共享 backdrop 透明度不一致。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/project-status/ProjectStatusControl.module.css`。
- 结论依据：完整读取该文件（185 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
