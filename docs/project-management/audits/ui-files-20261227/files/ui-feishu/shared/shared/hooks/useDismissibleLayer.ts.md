# `ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`

> 审计日期：2026-12-27 · 34 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

临时菜单/浮层共用的外部点击、Escape 关闭与焦点恢复。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/components/DropdownMenu.tsx`、`ui-feishu/shared/features/context-management/components/ContextControl.tsx`、`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/conversations/components/useCommandMenu.tsx`、`ui-feishu/shared/features/models/components/ModelSettingsControl.tsx`、`ui-feishu/shared/features/project-status/ProjectStatusControl.tsx`、`ui-feishu/shared/features/status-panel/StatusPanel.tsx`、`ui-feishu/shared/features/status-panel/focus/FocusControl.tsx`、`ui-feishu/src/AppRail.tsx`
- 导出：`useDismissibleLayer`

## 行为与动效接入

- `事件监听`：第 27, 28 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/hooks/useDismissibleLayer.ts`。
- 结论依据：完整读取该文件（34 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
