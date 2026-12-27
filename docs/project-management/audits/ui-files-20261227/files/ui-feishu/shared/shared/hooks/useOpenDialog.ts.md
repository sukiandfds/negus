# `ui-feishu/shared/shared/hooks/useOpenDialog.ts`

> 审计日期：2026-12-27 · 8 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

组件挂载时调用原生 dialog.showModal() 的小型 Hook。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/components/ModelInfoDialog.tsx`、`ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx`、`ui-feishu/shared/features/goals/components/GoalConfirmation.tsx`、`ui-feishu/shared/features/group-chat/components/CreateGroupDialog.tsx`、`ui-feishu/shared/features/models/components/ModelCatalogFeedback.tsx`、`ui-feishu/shared/features/project-directory/components/ArchiveRangeDialog.tsx`
- 导出：`useOpenDialog`

## 行为与动效接入

- `原生 dialog 挂载即 showModal`：第 4 行。
- `调用原生 showModal`：第 6 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/hooks/useOpenDialog.ts`。
- 结论依据：完整读取该文件（8 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
