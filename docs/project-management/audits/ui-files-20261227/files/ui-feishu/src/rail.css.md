# `ui-feishu/src/rail.css`

> 审计日期：2026-12-27 · 131 行 · 角色：全局/功能 CSS · 所属：应用入口与主壳层

## 作用

左侧导航、主题切换、底部导航及移动端抽屉的布局和样式。

## 选择器与结构

- 规则所在文件大小：131 行；CSS 模块：否。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.app-rail.expanded`：第 10, 115 行
  - `.rail-profile`：第 11, 97, 111 行
  - `.rail-profile strong`：第 31, 97 行
  - `.rail-item`：第 42, 97 行
  - `.rail-themes button`：第 42, 87, 91, 100, 127 行
  - `.rail-item span`：第 58, 97 行
  - `.rail-plugins`：第 73, 98 行
  - `.rail-plugins h3`：第 74, 97 行
  - `.rail-more summary svg:last-child`：第 76, 97 行
  - `.rail-themes`：第 79, 99 行
  - `.rail-themes span`：第 88, 92, 129 行
  - `.rail-themes button:first-child`：第 91, 128 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 124 行：animation:rail-in var(--duration-overlay) var(--ease-out);
- `transition:` 使用：第 57 行 `transition:var(--control-transition), box-shadow var(--duration-fast) var(--ease-out), scale var(--duration-press) var(--ease-out);`；第 77 行 `.rail-more summary svg:last-child { margin-left:auto; transition:transform var(--duration-menu) var(--ease-out); }`
- 硬编码色值/阴影（非主题 token）：第 123 行 `box-shadow:8px 0 24px #0004;`
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **抽屉入场和退场通道不同**：`.app-rail.expanded` 用 `rail-in` 动画 `transform`，退出用全局 `surface-out` 的 `translate`；快速关闭会跳帧。
- **重复定义**：`.app-rail.expanded` 在基础规则隐藏、移动媒体查询中显示并重写布局，`.rail-themes button` 也有多层覆盖；当前可工作但难判断最终值。
- **局部变量/颜色**：抽屉阴影使用 `#0004`，底栏和抽屉高度由 `--nav-height`（在 style.css 才定义）间接决定，跨文件依赖。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/src/rail.css`。
- 结论依据：完整读取该文件（131 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
