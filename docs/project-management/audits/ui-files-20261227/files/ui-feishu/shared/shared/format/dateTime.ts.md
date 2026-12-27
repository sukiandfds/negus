# `ui-feishu/shared/shared/format/dateTime.ts`

> 审计日期：2026-12-27 · 42 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

「通用前端基础设施」中的TypeScript 数据/逻辑/样式绑定模块，导出 `timeOfDay, monthDayTime, localDay, formatTimestamp, formatConversationTimestamp, formatRecordedTimestamp`。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationView.tsx`、`ui-feishu/shared/features/desktop/AutomationsWidget.tsx`、`ui-feishu/shared/features/desktop/CurrentTasksWidget.tsx`、`ui-feishu/shared/features/project-directory/components/ArchiveRangeDialog.tsx`、`ui-feishu/shared/features/project-directory/model/presentation.ts`、`ui-feishu/shared/features/project-entries/EntryDetailPanel.tsx`、`ui-feishu/shared/features/project-entries/EntrySummaryRow.tsx`、`ui-feishu/shared/features/project-entries/UpdateLogPanel.tsx`、`ui-feishu/shared/features/project-management/ProjectManagementApp.tsx`、`ui-feishu/shared/features/project-management/components/ProjectMemoryPanel.tsx`、`ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx`、`ui-feishu/shared/features/project-status/ProjectStatusControl.tsx` 等
- 导出：`timeOfDay`、`monthDayTime`、`localDay`、`formatTimestamp`、`formatConversationTimestamp`、`formatRecordedTimestamp`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/format/dateTime.ts`。
- 结论依据：完整读取该文件（42 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
