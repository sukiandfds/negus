# `ui-feishu/shared/features/settings/SettingsPage.tsx`

> 审计日期：2026-12-27 · 99 行 · 角色：React UI 组件 · 所属：设置导航和外观主题

## 作用

设置页容器：分类、搜索、未保存离开确认、项目选择和内容区切换动效。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/settings/ThemeChoices.tsx`、`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx`、`ui-feishu/shared/features/external-assistant/ExternalAssistant.tsx`、`ui-feishu/shared/features/connections/ConnectionsSettings.tsx`、`ui-feishu/shared/features/image-generation/ImageSettings.tsx`、`ui-feishu/shared/features/models/components/ChannelManager.tsx`、`ui-feishu/shared/features/desktop/WorkspacePanel.tsx`、`ui-feishu/shared/features/project-progress/ProjectProgressApp.tsx`、`ui-feishu/shared/features/project-management/ProjectManagementApp.tsx`、`ui-feishu/shared/features/device/SystemPanel.tsx`、`ui-feishu/shared/features/models/model/types.ts` 等
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`SettingsPage`

## 行为与动效接入

- `usePageMotion（WAAPI 页面淡入）`：第 2, 69 行。
- `事件监听`：第 65 行。

## 可能冲突与精简点

- **与 SettingsPage.module.css 冲突**：`.page` 已有 `ui-fade`，内容区又用 `usePageMotion`；外层 `.settings-overlay` 也淡入，打开设置时形成多层透明度叠加。
- **切换只做内容内 opacity**：分类切换由 WAAPI 从 .62 到 1，没有方向性位移；页面内局部卡片/面板还各自有 transition，若以后统一主题动效应移除这一处 WAAPI 或改用共享页面动效。
- **状态保存**：切换分类前通过 `leave` 处理 dirty，避免只靠动画掩盖未保存修改。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/settings/SettingsPage.tsx`。
- 结论依据：完整读取该文件（99 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
