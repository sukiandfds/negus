# `ui-feishu/shared/features/execution/components/ExecutionTimeline.module.css`

> 审计日期：2026-12-27 · 23 行 · 角色：局部 CSS 模块 · 所属：消息发送与执行状态/时间线

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：23 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.header`：第 1, 3 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`reveal`（第 23 行）
- `animation:` 使用：
  - 第 8 行：.spinner { width: 14px; height: 14px; animation: var(--spin-animation) 1.15s linear infinite; }
  - 第 15 行：.activity { display: grid; grid-template-columns: 18px minmax(0, 1fr); align-items: start; gap: 7px; animation: reveal 180ms var(--ease-out) both; }
- `transition:` 使用：第 4 行 `.header { transition: transform var(--duration-fast) var(--ease-spring); }`；第 6 行 `.header > svg:last-child { width: 14px; height: 14px; transition: transform var(--duration-medium) var(--ease-spring); }`；第 11 行 `.activitiesWrap { display: grid; grid-template-rows: 0fr; opacity: 0; visibility: hidden; transition: grid-template-rows var(--duration-overlay) var(--ease-spring), opacity var(--duration-medium) var(--ease-out), visibility 0s var(--duration-medium); }`；第 12 行 `.activitiesWrap.open { grid-template-rows: 1fr; opacity: 1; visibility: visible; transition: grid-template-rows var(--duration-overlay) var(--ease-spring), opacity var(--duration-medium) var(--ease-out), visibility 0s; }`

## 可能冲突与精简点

- **固定时长**：`reveal 180ms`、`activity` 的 transition、grid rows 的 250ms 未通过统一动画工具；展开时所有 activity 同时从 translateY(3px) 淡入，条目较多时会产生同时跳动。
- **布局动画**：`grid-template-rows: 0fr -> 1fr` 可行但与 native `details::details-content`（motion.css）并存，若 Activity 外层用 details 会叠两套展开机制。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/execution/components/ExecutionTimeline.module.css`。
- 结论依据：完整读取该文件（23 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
