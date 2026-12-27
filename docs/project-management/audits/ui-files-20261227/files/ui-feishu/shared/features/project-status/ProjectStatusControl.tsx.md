# `ui-feishu/shared/features/project-status/ProjectStatusControl.tsx`

> 审计日期：2026-12-27 · 277 行 · 角色：React UI 组件 · 所属：项目状态浮层和模型可用性检查

## 作用

项目状态按钮和浮层：本地缓存、展开轮询/事件刷新、任务消息定位和模型检查入口。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/recordUse.ts`、`ui-feishu/shared/shared/api/projectEvents.ts`、`ui-feishu/shared/features/desktop/useWorkspacePreference.ts`、`ui-feishu/shared/shared/format/dateTime.ts`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/shared/state/storage.ts`、`ui-feishu/shared/features/project-status/ProjectStatusControl.module.css`、`ui-feishu/shared/features/project-status/ModelCheckDialog.tsx`
- 被以下文件引用：`ui-feishu/shared/features/device/SystemPanel.tsx`
- 导出：`ProjectStatusControl`

## 行为与动效接入

- `requestAnimationFrame`：第 187 行。
- `setInterval`：第 146 行。
- `事件监听`：第 119, 150 行。

## 可能冲突与精简点

- **减少动效未被遵守**：`scrollIntoView({ behavior: "smooth" })` 是 JS 平滑滚动，全局 `scroll-behavior:auto` 不能覆盖它；需要先判断 `prefers-reduced-motion`，再改为 instant。
- **面板无出场巡游**：panel 条件渲染、没有 usePresence，也没有 CSS 入场动画（StatusMenu 的 UI 结果与其他弹层不同），关闭瞬间消失。
- **定时刷新仅在打开时运行**：每 2.5s 请求，页签隐藏时 `document.hidden` 判断，逻辑本身避免后台空转。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-status/ProjectStatusControl.tsx`。
- 结论依据：完整读取该文件（277 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
