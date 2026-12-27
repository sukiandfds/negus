# `ui-feishu/shared/features/app-update/components/AppUpdateNotice.module.css`

> 审计日期：2026-12-27 · 47 行 · 角色：局部 CSS 模块 · 所属：网页版本更新、Service Worker 更新与空闲自动刷新

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：47 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 2 行 composes: ui-glass ui-submit from global;
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.notice`：第 1, 42 行
  - `.conversation`：第 14, 38 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`notice-in`（第 32 行）
- `animation:` 使用：
  - 第 6 行：animation: notice-in var(--duration-overlay) var(--ease-spring);
- 硬编码色值/阴影（非主题 token）：第 12 行 `box-shadow: var(--material-highlight), 0 14px 36px rgb(0 0 0 / 32%);`

## 可能冲突与精简点

- **独立入场关键帧**：`notice-in var(--duration-overlay) var(--ease-spring)` 修改 transform，与全局 surface-in（translate）并行体系不统一；位置 top 由 `surface` 类硬编码到具体页面高度。
- **固定阴影**：`rgb(0 0 0 / 32%)` 等未落主题 shadow token；按钮组合 ui-submit 后又重写 min-height/padding。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/app-update/components/AppUpdateNotice.module.css`。
- 结论依据：完整读取该文件（47 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
