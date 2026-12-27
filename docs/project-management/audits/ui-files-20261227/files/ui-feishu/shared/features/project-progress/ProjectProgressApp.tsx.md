# `ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx`

> 审计日期：2026-12-27 · 138 行 · 角色：React UI 组件 · 所属：项目进度页面

## 作用

「项目进度页面」中的React UI 组件页面/控件，主要导出 `ProjectProgressApp`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/recordUse.ts`、`ui-feishu/shared/shared/format/dateTime.ts`、`ui-feishu/shared/features/project-entries/EntryDetailPanel.tsx`、`ui-feishu/shared/features/project-entries/EntrySummaryRow.tsx`、`ui-feishu/shared/features/project-entries/UpdateLogPanel.tsx`、`ui-feishu/shared/features/project-progress/data/progressApi.ts`、`ui-feishu/shared/features/project-entries/ProjectPage.module.css`
- 被以下文件引用：`ui-feishu/shared/features/settings/SettingsPage.tsx`
- 导出：`ProjectProgressApp`

## 行为与动效接入

- `事件监听`：第 33 行。

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx`。
- 结论依据：完整读取该文件（138 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
