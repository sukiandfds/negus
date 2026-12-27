# `ui-feishu/shared/features/goals/components/GoalConfirmation.module.css`

> 审计日期：2026-12-27 · 7 行 · 角色：局部 CSS 模块 · 所属：对话目标的读取、编辑和状态切换

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：7 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 1 行 .dialog { composes: ui-modal from global; }
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.dialog blockquote`：第 3, 4 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 2 行 `.dialog::backdrop { background: rgb(0 0 0 / 45%); }`
- `::backdrop`：第 2 行

## 可能冲突与精简点

- 存在硬编码颜色/阴影，主题切换和 future palette 调整需要逐个改。
- 遮罩色在组件内自定义，与共享 backdrop 透明度不一致。
- 同名规则后置覆盖较多，增加选择器优先级与维护风险；合并前要核对响应式上下文。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/goals/components/GoalConfirmation.module.css`。
- 结论依据：完整读取该文件（7 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
