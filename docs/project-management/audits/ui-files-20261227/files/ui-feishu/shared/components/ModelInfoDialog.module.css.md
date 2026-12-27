# `ui-feishu/shared/components/ModelInfoDialog.module.css`

> 审计日期：2026-12-27 · 18 行 · 角色：局部 CSS 模块 · 所属：共享 UI 组件

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：18 行；CSS 模块：是。
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 18 行 `.dialog::backdrop { background: rgb(0 0 0 / .45); }`
- `::backdrop`：第 18 行

## 可能冲突与精简点

- **与共享 dialog 并存**：组件没有 composes ui-dialog，自己设置 radius/shadow/backdrop；会被 motion.css 通用 `dialog[open]` 的 surface-in 命中，退出没有 usePresence。
- **遮罩硬编码**：`rgb(0 0 0/.45)`。

## 可删减评估

- 未发现不影响行为的整段删除项。

## 证据

- 文件：`ui-feishu/shared/components/ModelInfoDialog.module.css`。
- 结论依据：完整读取该文件（18 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
