# `ui-feishu/shared/features/group-chat/hooks/useGroupRoom.ts`

> 审计日期：2026-12-27 · 385 行 · 角色：TypeScript 数据/逻辑/样式绑定 · 所属：群聊快照、消息、成员、发送、编辑与转发

## 作用

「群聊快照、消息、成员、发送、编辑与转发」中的TypeScript 数据/逻辑/样式绑定模块，导出 `useGroupRoom`。

## 接口与依赖

- 本地导入：`ui-feishu/shared/features/conversations/state/historyMerge.ts`、`ui-feishu/shared/features/conversations/state/optimisticMessage.ts`、`ui-feishu/shared/shared/model/media.ts`、`ui-feishu/shared/features/group-chat/data/groupMemberStorage.ts`、`ui-feishu/shared/features/group-chat/data/groupReads.ts`、`ui-feishu/shared/features/group-chat/data/groupApi.ts`、`ui-feishu/shared/features/group-chat/data/groupSnapshot.ts`、`ui-feishu/shared/features/group-chat/model/types.ts`、`ui-feishu/shared/features/group-chat/realtime/useGroupEvents.ts`、`ui-feishu/shared/features/group-chat/model/sendReceipt.ts`
- 被以下文件引用：`ui-feishu/shared/features/group-chat/components/GroupWorkspace.tsx`
- 导出：`useGroupRoom`

## 行为与动效接入

- `setInterval`：第 208 行。
- `setTimeout`：第 171 行。

## 可能冲突与精简点

- 未发现直接的 CSS/动画冲突；它是数据、状态或纯逻辑模块，主要风险是与视图层的竞态/重复请求有关，单独删除会破坏调用方。

## 可删减评估

- 未发现可整段删除且不影响现有行为的代码；优先按上面的冲突点合并/复用。

## 证据

- 文件：`ui-feishu/shared/features/group-chat/hooks/useGroupRoom.ts`。
- 结论依据：完整读取该文件（385 行）；行号均按当前工作树。
- 相邻共享规范：`ui-feishu/shared/styles/tokens.css`、`motion.css`、`controls.css`、`global.css`。
