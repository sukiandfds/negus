# `ui-feishu/shared/features/desktop/AutomationsWidget.module.css`

> 审计日期：2026-12-27 · 39 行 · 角色：局部 CSS 模块 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：39 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.schedule`：第 9, 10 行
  - `.next`：第 9, 11 行
  - `.empty`：第 13, 14 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 18 行 `.dialog::backdrop { background: #0008; }`
- `::backdrop`：第 18 行

## 可能冲突与精简点

- **弹窗样式独立**：dialog 手写 width/border/radius/backdrop；没有组合 ui-dialog，依赖 motion.css 的通用 dialog 入场，和 CurrentTasks 的 enter 不同。
- **无 transition/动画声明**，但内部按钮 hover 是局部统一颜色；阴影/遮罩使用 `#0008`。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/desktop/AutomationsWidget.module.css`。
- 结论依据：完整读取该文件（39 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
