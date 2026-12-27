# `ui-feishu/shared/features/desktop/EditableDesktop.tsx`

> 审计日期：2026-12-27 · 164 行 · 角色：React UI 组件 · 所属：工作台桌面、任务/定时任务/时钟组件及布局编辑

## 作用

工作台桌面编辑器：网格区域、绘制识别、拖拽/缩放、键盘移动、幽灵框和菜单。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/rendering/ContentRenderer.tsx`、`ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx`、`ui-feishu/shared/features/desktop/AutomationsWidget.tsx`、`ui-feishu/shared/features/desktop/LiveClock.tsx`、`ui-feishu/shared/features/desktop/useDesktopWorkspace.ts`、`ui-feishu/shared/features/desktop/desktopShapes.ts`、`ui-feishu/shared/features/desktop/EditableDesktop.module.css`
- 被以下文件引用：`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`
- 导出：`EditableDesktop`

## 行为与动效接入

- `调用原生 showModal`：第 39 行。
- `requestAnimationFrame`：第 69, 80 行。
- `事件监听`：第 47, 48 行。
- `JSX 内联 style`：第 128 行。

## 可能冲突与精简点

- 自行调用原生 `showModal` 并条件卸载；没有统一的退出保留，关闭形态与共享弹窗不同。
- 存在内联样式；静态视觉样式应留在统一主题/组件类，内联仅保留动态几何/数据颜色。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/desktop/EditableDesktop.tsx`。
- 结论依据：完整读取该文件（164 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
