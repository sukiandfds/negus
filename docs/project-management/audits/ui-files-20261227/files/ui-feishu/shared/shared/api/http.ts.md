# `ui-feishu/shared/shared/api/http.ts`

> 审计日期：2026-12-27 · 77 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：通用前端基础设施

## 作用

「通用前端基础设施」中的TypeScript 数据/逻辑/样式绑定模块，导出 `HttpError, hasAccessToken, withAccessToken, fetchJson, postJson, patchJson, deleteJson`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/shared/api/occupation.ts`
- 被以下文件引用：`ui-feishu/shared/features/agent-sharing/components/AgentMessageShareControl.tsx`、`ui-feishu/shared/features/agent-sharing/navigation/openAgentConversation.ts`、`ui-feishu/shared/features/app-update/data/versionApi.ts`、`ui-feishu/shared/features/attachments/data/attachmentApi.ts`、`ui-feishu/shared/features/attachments/hooks/useAttachmentDraft.ts`、`ui-feishu/shared/features/connections/ConnectionsSettings.tsx`、`ui-feishu/shared/features/context-management/data/contextApi.ts`、`ui-feishu/shared/features/conversations/components/ConversationActions.tsx`、`ui-feishu/shared/features/conversations/components/SecretInputDialog.tsx`、`ui-feishu/shared/features/conversations/components/toolOptions.ts`、`ui-feishu/shared/features/conversations/data/conversationApi.ts`、`ui-feishu/shared/features/conversations/data/followUpQueueApi.ts` 等
- 导出：`HttpError`、`hasAccessToken`、`withAccessToken`、`fetchJson`、`postJson`、`patchJson`、`deleteJson`

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/shared/api/http.ts`。
- 结论依据：完整读取该文件（77 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
