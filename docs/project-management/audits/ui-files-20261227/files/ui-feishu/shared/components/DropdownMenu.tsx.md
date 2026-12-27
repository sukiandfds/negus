# `ui-feishu/shared/components/DropdownMenu.tsx`

> 审计日期：2026-12-27 · 76 行 · 角色：React UI 组件 · 所属：共享 UI 组件

## 作用

共享下拉菜单：按钮锚定定位、默认焦点、外部点击/Escape 关闭和退出保留。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/WorkspaceActions.tsx`、`ui-feishu/shared/features/project-directory/components/ConversationList.tsx`
- 导出：`DropdownMenu`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 13 行。
- `通过 portal 挂到 body`：第 3, 56 行。
- `JSX 内联 style`：第 58 行。

## 可能冲突与精简点

- **使用 ConversationActions.module.css**：一个共享组件却依赖对话功能样式文件；若调整对话菜单宽度/定位，会同步影响全局菜单。
- **动态内联样式**：title 行用 style 设置 padding/color/fontSize，绕过主题类；可抽菜单分组标题类避免与菜单项样式漂移。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/components/DropdownMenu.tsx`。
- 结论依据：完整读取该文件（76 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
