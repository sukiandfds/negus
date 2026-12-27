# `ui-feishu/public/sw.js`

> 审计日期：2026-12-27 · 63 行 · 角色：Service Worker · 所属：前端配置/说明

## 作用

Service Worker：应用壳缓存、版本清理、导航回退和静态资源缓存。

## 可能冲突与精简点

- Service Worker 缓存不包含 `/api` 和 `/events`；`skipWaiting` 由消息控制。更新时如果新 HTML/旧 CSS 混用，可能造成短时样式跳变，发布代码应保持构建版本一致。

## 可删减评估

- 配置/文档本身按用途保留；除上述设置外没有可直接删除的样式逻辑。

## 证据

- 文件：`ui-feishu/public/sw.js`。
- 结论依据：完整读取该文件（63 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
