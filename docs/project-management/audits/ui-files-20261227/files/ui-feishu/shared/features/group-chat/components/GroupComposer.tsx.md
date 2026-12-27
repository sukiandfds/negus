# `ui-feishu/shared/features/group-chat/components/GroupComposer.tsx`

> 审计日期：2026-12-27 · 128 行 · 角色：React UI 组件 · 所属：群聊快照、消息、成员、发送、编辑与转发

## 作用

「群聊快照、消息、成员、发送、编辑与转发」中的React UI 组件页面/控件，主要导出 `GroupComposerCopy, defaultGroupComposerCopy, GroupComposer`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/components/useCommandMenu.tsx`、`ui-feishu/shared/features/conversations/components/MessageInput.tsx`、`ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx`、`ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts`、`ui-feishu/shared/features/conversations/components/QuoteDraft.tsx`、`ui-feishu/shared/features/conversations/components/MessageEditingBar.tsx`、`ui-feishu/shared/shared/model/media.ts`、`ui-feishu/shared/features/conversations/components/ConversationComposer.module.css`、`ui-feishu/shared/features/group-chat/components/GroupComposer.module.css`
- 被以下文件引用：`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`
- 导出：`GroupComposerCopy`、`defaultGroupComposerCopy`、`GroupComposer`

## 行为与动效接入

- `requestAnimationFrame`：第 66 行。

## 可能冲突与精简点

- **复用单聊输入样式**：直接导入 ConversationComposer.module.css 的 positioner/composer 等，新增群聊特有布局需沿同一套移动端网格；避免复制第二份输入框样式。
- **共享高度动画**：MessageInput 用 WAAPI 动画高度，群聊和单聊共享，行为一致。

## 可删减评估

- 未发现其他 UI 文件引用以下符号，可收窄 export（保留函数本身，当前行为不变）：`defaultGroupComposerCopy`.

## 证据

- 文件：`ui-feishu/shared/features/group-chat/components/GroupComposer.tsx`。
- 结论依据：完整读取该文件（128 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
