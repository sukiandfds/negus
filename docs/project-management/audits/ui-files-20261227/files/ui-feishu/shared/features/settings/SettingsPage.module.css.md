# `ui-feishu/shared/features/settings/SettingsPage.module.css`

> 审计日期：2026-12-27 · 109 行 · 角色：局部 CSS 模块 · 所属：设置导航和外观主题

## 作用

设置页两栏布局、导航、分组面板、表单、主题按钮和移动响应式样式。

## 选择器与结构

- 规则所在文件大小：109 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.page`：第 1, 87 行
  - `.navigation`：第 16, 87 行
  - `.navHeading h2`：第 18, 91 行
  - `.search`：第 20, 90 行
  - `.navigation nav`：第 22, 88 行
  - `.navigation nav button`：第 23, 89 行
  - `.brand`：第 25, 90 行
  - `.contentInner`：第 27, 85, 92 行
  - `.contentHeader`：第 28, 93 行
  - `.contentHeader h1`：第 29, 94 行
  - `.contentHeader p`：第 30, 95 行
  - `.panel`：第 40, 41, 85 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:` 使用：
  - 第 1 行：.page { animation:var(--fade-animation) var(--duration-menu) var(--ease-out); height:100%; width:100%; display:grid; grid-template-columns:240px minmax(0,1fr); color:var(--color-text); background:var(--color-bg); }
- `transition:` 使用：第 13 行 `transition:var(--control-transition);`；第 107 行 `.themes button { background-image:var(--gloss); transition:var(--control-transition), scale var(--duration-press) var(--ease-spring); }`
- 本文件包含减少动态效果分支；仍需核对全局兜底是否与限定条件冲突。

## 可能冲突与精简点

- **页面动画重复**：`.page` 自带 ui-fade，同页有外层 usePresence、LazyPage 和 usePageMotion；建议页面容器只保留一个进入动画。
- **通用表单按钮作用域很宽**：`.page button`、`.page input:not(.search input)` 影响页内所有子模块（含嵌套工作台/模型面板），容易覆盖子组件按钮样式；应使用明确组件类或统一 table/control 组件。
- **主题按钮**：`.themes button` 以 background-image gloss、scale 过渡；同时 `ThemeChoices` 在侧栏也复用类。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/settings/SettingsPage.module.css`。
- 结论依据：完整读取该文件（109 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
