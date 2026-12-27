# `ui-feishu/shared/shared/api/projectEvents.ts`

> 审计日期：2026-12-27 · 42 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

「通用前端基础设施」中的TypeScript 数据/逻辑/样式绑定模块，导出 `onFeatureChange, publishFeatureChange, publishProjectStream, observeProjectStream`。

## 接口与依赖

- 本地导入：无
- 被以下文件引用：`ui-feishu/shared/features/app-update/hooks/useAppUpdate.ts`、`ui-feishu/shared/features/conversations/realtime/useConversationEvents.ts`、`ui-feishu/shared/features/desktop/useWorkspacePreference.ts`、`ui-feishu/shared/features/employee-capabilities/hooks/useEmployeeCapability.ts`、`ui-feishu/shared/features/employee-growth/hooks/useEmployeeGrowth.ts`、`ui-feishu/shared/features/group-chat/hooks/useGroupChats.ts`、`ui-feishu/shared/features/group-chat/realtime/useGroupEvents.ts`、`ui-feishu/shared/features/image-generation/ImageSettings.tsx`、`ui-feishu/shared/features/native-codex/NativeCodexSettings.tsx`、`ui-feishu/shared/features/project-management/ProjectManagementApp.tsx`、`ui-feishu/shared/features/project-status/ProjectStatusControl.tsx`、`ui-feishu/shared/features/status-panel/panelCache.ts` 等
- 导出：`onFeatureChange`、`publishFeatureChange`、`publishProjectStream`、`observeProjectStream`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/api/projectEvents.ts`。
- 结论依据：完整读取该文件（42 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
