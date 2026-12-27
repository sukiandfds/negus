# `ui-feishu/shared/features/project-directory/components/ConversationList.tsx`

> 审计日期：2026-12-27 · 71 行 · 角色：React UI 组件 · 所属：消息列表目录、分类手势、当前任务快照

## 作用

消息分类页外壳：搜索/筛选、分类指示条、横向页面容器、新建/归档操作与移动导航入口。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/project-directory/hooks/useFilterSwipe.ts`、`ui-feishu/shared/shared/hooks/useEdgeBounce.ts`、`ui-feishu/shared/features/project-directory/components/ArchiveRangeDialog.tsx`、`ui-feishu/shared/features/conversations/components/MessageActions.module.css`、`ui-feishu/shared/features/project-directory/components/ConversationRows.tsx`、`ui-feishu/shared/components/DropdownMenu.tsx`、`ui-feishu/shared/features/conversations/hooks/useThreadResidency.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`ConversationList`

## 行为与动效接入

- `JSX 内联 style`：第 64 行。
- `data-settling 过渡开关`：第 45 行。

## 可能冲突与精简点

- 存在内联样式；静态视觉样式应留在统一主题/组件类，内联仅保留动态几何/数据颜色。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`。
- 结论依据：完整读取该文件（71 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
