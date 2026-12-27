# `ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`

> 审计日期：2026-12-27 · 330 行 · 角色：React UI 组件 · 所属：群聊快照、消息、成员、发送、编辑与转发

## 作用

群聊工作区：头部、消息、输入框、详情抽屉、重命名、多选转发和页面组装。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/hooks/useMotion.ts`、`ui-feishu/shared/features/group-chat/hooks/useGroupRoom.ts`、`ui-feishu/shared/features/group-chat/components/MessageTimeline.tsx`、`ui-feishu/shared/features/group-chat/components/GroupComposer.tsx`、`ui-feishu/shared/features/group-chat/model/types.ts`、`ui-feishu/shared/features/conversations/components/ForwardMessageDialog.tsx`、`ui-feishu/shared/features/conversations/components/WorkspaceActions.tsx`、`ui-feishu/shared/shared/api/http.ts`、`ui-feishu/shared/shared/id/clientId.ts`、`ui-feishu/shared/features/project-directory/model/conversationDirectory.ts`、`ui-feishu/shared/features/group-chat/hooks/useGroupChats.ts`、`ui-feishu/shared/features/project-directory/model/workspaceTypes.ts` 等
- 被以下文件引用：`ui-feishu/src/FeishuApp.tsx`
- 导出：`GroupWorkspace`

## 行为与动效接入

- `usePresence（进入/退出保留）`：第 1, 112 行。
- `JSX 内联 style`：第 54, 196 行。

## 可能冲突与精简点

- **硬编码群头像色**：`#7465a6` 在详情和大头像各写一次，浅/深主题下都不走主题色 token；改一处会漏另一处。
- **群聊工作区进场**：`chat-workspace` 命中 motion.css ui-fade；详情 `detail-panel` 用 usePresence + surface-in/out，与单聊详情一致，但内部消息行仍播放 message-in。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`。
- 结论依据：完整读取该文件（330 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
