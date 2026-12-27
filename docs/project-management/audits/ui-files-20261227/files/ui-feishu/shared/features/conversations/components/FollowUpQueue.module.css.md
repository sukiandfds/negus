# `ui-feishu/shared/features/conversations/components/FollowUpQueue.module.css`

> 审计日期：2026-12-27 · 3 行 · 角色：局部 CSS 模块 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：3 行；CSS 模块：是。
- 未发现完全同名的选择器重复定义。

## 动效与视觉令牌审计

- 自定义 `@keyframes`：`fadeNotice`（第 3 行）
- `animation:` 使用：
  - 第 2 行：.notice { position: fixed; z-index: 20; bottom: 22%; left: 50%; transform: translateX(-50%); padding: 6px 12px; border-radius: var(--radius-card); background: var(--color-surface-raised); color: var(--color-text); box-shadow: var(--shadow-menu); pointer-events: none; animation: fadeNotice .2s ease 1s forwards; }

## 可能冲突与精简点

- 文件自定义了关键帧；它不是 `ui-*` 主题动画，后续若通用弹层/面板变更，容易与全局入场重复或产生不同节奏。
- 存在字面时长/曲线；主题时长调整后该处不会同步变化。

## 可删减评估

- 未发现不影响行为的整段删除项。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/FollowUpQueue.module.css`。
- 结论依据：完整读取该文件（3 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
