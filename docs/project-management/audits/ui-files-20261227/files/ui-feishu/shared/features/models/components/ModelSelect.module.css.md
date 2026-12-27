# `ui-feishu/shared/features/models/components/ModelSelect.module.css`

> 审计日期：2026-12-27 · 46 行 · 角色：局部 CSS 模块 · 所属：模型目录、渠道、默认模型与推理强度

## 作用

模型/配置选择器、设置菜单、触发器、设置行与错误提示样式。

## 选择器与结构

- 规则所在文件大小：46 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 12 行 .trigger { composes: ui-trigger from global; max-width: min(220px, 46vw); }；第 15 行 composes: ui-menu from global;；第 39 行 .refreshButton { composes: ui-icon from global; color: var(--color-text-muted); }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.settings`：第 5, 43 行
  - `.trigger`：第 10, 43 行
  - `.settingsMenu`：第 12, 44 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。

## 可能冲突与精简点

- **菜单/触发器组合**：settingsMenu composes ui-menu；触发器 ui-trigger。高度复用，不需改。
- **固定宽度/移动端**：300px / max-width-calc 属于局部布局，不是主题冲突。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/models/components/ModelSelect.module.css`。
- 结论依据：完整读取该文件（46 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
