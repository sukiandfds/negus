# `ui-feishu/shared/components/morandi.css`

> 审计日期：2026-12-27 · 9 行 · 角色：全局/功能 CSS · 所属：共享 UI 组件

## 作用

员工与标签的莫兰迪色映射，以及头像/标签/入口图标的统一着色。

## 选择器与结构

- 规则所在文件大小：9 行；CSS 模块：否。
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 7 行 `.avatar[data-employee], .contact-main[data-morandi] > .avatar { background-color:var(--morandi); color:#f4f6ff; }`；第 9 行 `.sp-entry > i[data-morandi] { background:var(--morandi); color:#fff; }`

## 可能冲突与精简点

- 存在硬编码颜色/阴影，主题切换和 future palette 调整需要逐个改。

## 可删减评估

- 未发现不影响行为的整段删除项。

## 证据

- 文件：`ui-feishu/shared/components/morandi.css`。
- 结论依据：完整读取该文件（9 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
