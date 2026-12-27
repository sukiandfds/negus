# `ui-feishu/shared/features/goals/components/GoalControl.module.css`

> 审计日期：2026-12-27 · 39 行 · 角色：局部 CSS 模块 · 所属：对话目标的读取、编辑和状态切换

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：39 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.root`：第 1, 27 行
  - `.row`：第 1, 27 行
  - `.summary`：第 3, 28 行
  - `.objective`：第 6, 29 行
  - `.actions button`：第 9, 17, 30 行
  - `.editor button`：第 9, 17 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`editor-in`（第 17 行）
- `animation:` 使用：
  - 第 15 行：.spinner { animation: var(--spin-animation) .9s linear infinite; }
  - 第 16 行：.editor { z-index: 100; position: fixed; inset: 0 0 0 auto; margin: 0; height: 100dvh; max-height: 100dvh; width: min(480px, 100vw); max-width: 100vw; border: 1px solid var(--color-border-strong); padding: 16px; background: var(--color-surface); color: var(--color-text); animation: editor-in var(--duration-overlay) var(--ease-spring); }
- `transition:` 使用：第 18 行 `.actions button, .editor button { transition: background var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-spring); }`

## 可能冲突与精简点

- **弹窗动画自建**：`.editor` 用 `editor-in` transform 位移入场，其他原生 dialog 走 motion.css/ui-dialog-in；关闭时组件直接卸载，没有退出动画。
- **动作态两通道**：按钮 `:active` 用 `transform`，若这些按钮同时命中通用 `button` 过渡或 motion 的 `scale`，要避免两套缩放。
- **编辑器重复文案/布局**：它同时 ambit 了目标卡片与目标编辑抽屉，选择器较宽，且 `GoalObjectiveEditor` 等复用时需防止误命中。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/goals/components/GoalControl.module.css`。
- 结论依据：完整读取该文件（39 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
