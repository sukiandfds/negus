# `ui-feishu/index.html`

> 审计日期：2026-12-27 · 26 行 · 角色：HTML 入口 · 所属：前端配置/说明

## 作用

浏览器 HTML 壳：主题恢复、meta、图标、manifest 和 React 入口脚本。

## 可能冲突与精简点

- 首屏主题由 `/api/desktop/theme.js` + localStorage 缓存恢复；若服务脚本加载失败，只有本地缓存可避免闪白/闪暗，主题切换动画应继续由 `tokens.css` 的唯一 `data-theme` 控制。

## 可删减评估

- 配置/文档本身按用途保留；除上述设置外没有可直接删除的样式逻辑。

## 证据

- 文件：`ui-feishu/index.html`。
- 结论依据：完整读取该文件（26 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
