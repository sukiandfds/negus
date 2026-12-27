# `ui-feishu/shared/features/conversations/components/MessageActions.module.css`

> 审计日期：2026-12-27 · 19 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：19 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 9 行 .button { composes: ui-icon from global; width: 24px; height: 24px; flex: 0 1 auto; color: inherit; }
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 19 行：.spinning { animation: var(--spin-animation) .9s linear infinite; }

## 可能冲突与精简点

- 存在字面时长/曲线；主题时长调整后该处不会同步变化。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/MessageActions.module.css`。
- 结论依据：完整读取该文件（19 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
