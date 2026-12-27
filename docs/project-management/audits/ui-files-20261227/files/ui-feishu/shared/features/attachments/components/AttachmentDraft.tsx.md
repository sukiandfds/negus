# `ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx`

> 审计日期：2026-12-27 · 86 行 · 角色：React UI 组件 · 所属：输入框附件选择、上传、预览与发送

## 作用

「输入框附件选择、上传、预览与发送」中的React UI 组件页面/控件，主要导出 `AttachmentButton, AttachmentPreviews`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/format/fileSize.ts`、`ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts`、`ui-feishu/shared/features/attachments/components/AttachmentDraft.module.css`
- 被以下文件引用：`ui-feishu/shared/features/conversations/components/ConversationComposer.tsx`、`ui-feishu/shared/features/group-chat/components/GroupComposer.tsx`
- 导出：`AttachmentButton`、`AttachmentPreviews`

## 可能冲突与精简点

- **隐藏文件输入**：类 `hiddenInput` 复用 ui-hidden；按钮 label 用 `styles.disabled` 阻止点击但未设 aria-disabled，辅助技术读到的状态可能不完整。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/attachments/components/AttachmentDraft.tsx`。
- 结论依据：完整读取该文件（86 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
