# `ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.module.css`

> 审计日期：2026-12-27 · 61 行 · 角色：局部 CSS 模块 · 所属：分享当前对话链接和二维码

## 作用

该文件为项目配置/资产。

## 选择器与结构

- 规则所在文件大小：61 行；CSS 模块：是。
- 通过 `composes` 复用共享类：第 1 行 .backdrop { composes: ui-backdrop from global; }；第 2 行 .dialog { composes: ui-dialog ui-sheet from global; --sheet-width: 390px; padding: 18px; }；第 3 行 .iconButton { composes: ui-icon from global; }；第 37 行 composes: ui-primary from global;
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.dialog`：第 1, 53 行
  - `.qrArea`：第 6, 59 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 16 行 `background: #fff;`

## 可能冲突与精简点

- **入场与退出通道不一致**：`.dialog` 组合 ui-dialog（transform 的关键帧 ui-dialog-in），组件用 usePresence 退出，但退出动画由全局 surface-out 的 translate 驱动；快速关闭会切换变换属性而跳一下。
- **QR 白底/图标色硬编码**：二维码白底 #fff 和生成颜色 #171717 是功能图像必要颜色，属于合理例外；其他边框/圆角可继续复用 tokens。

## 可删减评估

- 已使用 composes 复用共享样式；无重复展开可删除。
- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/conversation-sharing/components/ShareConversationDialog.module.css`。
- 结论依据：完整读取该文件（61 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
