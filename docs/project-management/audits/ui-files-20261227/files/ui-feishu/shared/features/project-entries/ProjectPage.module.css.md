# `ui-feishu/shared/features/project-entries/ProjectPage.module.css`

> 审计日期：2026-12-27 · 219 行 · 角色：局部 CSS 模块 · 所属：项目条目的列表/详情/更新日志展示

## 作用

项目进度/管理/记忆页面通用样式，包含列表、详情抽屉、记忆面板和状态徽标。

## 选择器与结构

- 规则所在文件大小：219 行；CSS 模块：是。
- 同名选择器多次出现（多为响应式/后置覆盖，需逐条确认）：
  - `.header`：第 8, 186 行
  - `.header > svg`：第 17, 186 行
  - `.heading span`：第 21, 187 行
  - `.scrollArea`：第 27, 189 行
  - `.projectOverview`：第 30, 190 行
  - `.projectCopy h2`：第 33, 191 行
  - `.projectFacts`：第 35, 192 行
  - `.projectFacts span`：第 36, 193 行
  - `.projectFacts strong`：第 38, 194 行
  - `.managerAction`：第 39, 195 行
  - `.managerError`：第 44, 196 行
  - `.pageBuilder`：第 45, 197 行

## 动效与视觉令牌审计

- 自定义 `@keyframes`：无。
- `animation:`：无。
- 硬编码色值/阴影（非主题 token）：第 65 行 `.draftStatus { display: inline-flex; align-items: center; gap: 5px; border: 1px solid rgba(240,166,117,.45); border-radius: var(--radius-tag); padding: 4px 6px; color: var(--color-warning); font-size: var(--text-badge); white-space: nowrap; }`；第 95 行 `.priorityTag { border-color: rgba(229, 111, 45, .45); color: var(--color-warning); font-family: var(--font-mono); }`；第 96 行 `.status-in_progress { border-color: rgba(138, 180, 248, .5); color: var(--color-accent); }`；第 97 行 `.status-implemented_pending_review, .status-accepted, .status-completed { border-color: rgba(105, 207, 141, .4); color: var(--color-success); }`；第 98 行 `.status-blocked { border-color: rgba(229, 111, 45, .6); color: var(--color-warning); }`；第 134 行 `.memoryOverlay { position: fixed; z-index: 50; inset: 0; display: flex; align-items: stretch; justify-content: flex-end; background: rgba(0, 0, 0, .48); }`；第 135 行 `.memoryDialog { display: grid; width: min(650px, 100%); height: 100%; grid-template-rows: auto minmax(0, 1fr); border-left: 1px solid var(--color-border-strong); background: var(--color-bg); box-shadow: -12px 0 32px rgba(0, 0, 0, .22); }`；第 145 行 `.errorState { display: grid; gap: 8px; border: 1px solid rgba(229, 111, 45, .45); padding: 16px; color: var(--color-text-secondary); font-size: var(--text-label); }`；第 149 行 `.detailOverlay { position: fixed; z-index: 40; inset: 0; display: flex; justify-content: flex-end; background: rgba(0, 0, 0, .48); }`；第 150 行 `.detailPanel { display: grid; width: min(580px, 100%); height: 100%; grid-template-rows: auto minmax(0, 1fr); border-left: 1px solid var(--color-border-strong); background: var(--color-bg); box-shadow: -12px 0 32px rgba(0, 0, 0, .22); }`
- `!important`：第 73 行 `.healthNormal, .health-normal { color: var(--color-success) !important; }`；第 74 行 `.health-attention { color: var(--color-warning) !important; }`；第 75 行 `.health-blocked { color: var(--color-warning) !important; }`

## 可能冲突与精简点

- **大量硬编码状态色**：warning/accent/success 的边框仍用 rgba，且 `rgba(229,111,45)` 与 `var(--color-warning)` 并非同一主题语义；状态标签在不同主题可能失衡。
- **抽屉出现卸载**：`.detailOverlay`/`.memoryOverlay` 是条件挂载，没有动画（无 usePresence），与 status-panel/drawer 的滑入退出不一致。
- **新规则大量重复媒体查询**：多段 760px 重写各模块，适合拆出共用响应式与抽屉容器。

## 可删减评估

- 同名规则中若有完全相同的最终声明可合并，但本次静态审计不把任一条直接判定为可删；需按媒体查询/后置覆盖语义合并。

## 证据

- 文件：`ui-feishu/shared/features/project-entries/ProjectPage.module.css`。
- 结论依据：完整读取该文件（219 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
