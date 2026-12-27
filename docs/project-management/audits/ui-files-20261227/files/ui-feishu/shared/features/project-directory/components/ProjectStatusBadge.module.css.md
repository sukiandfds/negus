# `ui-feishu/shared/features/project-directory/components/ProjectStatusBadge.module.css`

> 审计日期：2026-12-27 · 4 行 · 角色：局部 CSS 模块 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：4 行；CSS 模块：是。
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 2 行 `.badge[data-status="answering"] { background: var(--color-success); box-shadow: 0 0 0 3px rgb(105 207 141 / 12%); }`；第 3 行 `.badge[data-status="occupied"] { background: var(--color-danger); box-shadow: 0 0 0 3px rgb(223 107 100 / 12%); }`

## 可能冲突与精简点

- 存在硬编码颜色/阴影，主题切换和 future palette 调整需要逐个改。

## 可删减评估

- 未发现不影响行为的整段删除项。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/components/ProjectStatusBadge.module.css`。
- 结论依据：完整读取该文件（4 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
