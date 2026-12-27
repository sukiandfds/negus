# `ui-feishu/shared/features/conversations/components/ConversationDetails.tsx`

> 审计日期：2026-12-27 · 23 行 · 角色：React UI 组件 · 所属：单聊对话的读取、渲染、输入、发送、队列与操作

## 作用

「单聊对话的读取、渲染、输入、发送、队列与操作」中的React UI 组件页面/控件，主要导出 `ConversationDetails`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/status-panel/StatusPanel.tsx`、`ui-feishu/shared/features/employee-capabilities/components/EmployeeCapabilityPanel.tsx`、`ui-feishu/shared/features/employee-growth/components/EmployeeGrowthPanel.tsx`、`ui-feishu/shared/components/Avatar.tsx`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ChatWorkspace.tsx`
- 导出：`ConversationDetails`

## 可能冲突与精简点

- 未发现独立的关键帧或全局样式覆盖；重点复用的是构件的共同主题类，保持现状即可。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/conversations/components/ConversationDetails.tsx`。
- 结论依据：完整读取该文件（23 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
